# Hearthlight — design and module contracts

Hearthlight is an original top-down pixel-art RPG that runs in any browser (desktop and phone).
You play a traveler who has just settled in the village of Hearthvale. Your companion is
**Lyra**, an arcane ranger with her own mind: a soul (identity, values, history), feelings,
needs, memories, opinions and relationships with every person she meets. She can be driven by
Claude (through claude.ai when the game is published as an Artifact, or through the player's
own API key) or by a built-in offline mind. Either way the same action system moves her body.

This document is the contract between modules. **If you own a module, implement exactly the
interface described here.** Other modules are being written at the same time against the same
text, so a renamed method or a changed payload breaks someone else's code.

**Every change walks [docs/IMPACT.md](docs/IMPACT.md)**: the axes a change can ripple across
(builds, terrain, places, characters, states, devices, weather, Claude on or off, saves,
story branches) and the systems that must react to each. Say which axes a change touches.

---

## 0. Quality bar

- It should feel like a polished, modern pixel game: crisp 16 px tiles, detailed shaded
  sprites with dark outlines, smooth animation, juicy feedback (hit flash, hit-stop, screen
  shake, particles, damage numbers), warm dynamic lighting at night, weather, ambient life.
- Lyra must feel like a person: she reacts to events in her own voice, remembers, holds
  opinions, has moods and needs, refuses things that go against her values, and keeps
  standing orders (attack mode, follow, stay, jobs) without asking permission each time.
- **Lyra lives for herself (§16 — this overrides anything earlier that reads otherwise).**
  She is not there to answer, serve, save or help the player. She travels with them by her
  own choice, while it is good for her. Every order is a request she weighs. If she judges
  the player's choices wrong, fears them, stops trusting them, or fears for her life, she
  refuses, stops them, runs, or leaves.
- **The game is 2D pixel art.** Mood borrowed from low-res "lost console game" reels: cool
  blue nights with one or two warm glowing practical lights per scene, bloom, fog, a faint
  ordered dither and vignette, smooth shaded surfaces rather than flat blocky textures (§18).
- Everything works offline and without Claude. Claude makes her deeper, never required.
- No external assets: all art is generated in code at boot into canvases; all sound is
  synthesized with WebAudio. No network calls except the optional Claude paths and Google Fonts.
- Mobile: touch joystick + buttons, a usable chat, readable panels at 390 px wide.
- Performance: 60 fps on a mid-range phone. Avoid per-frame allocations in hot loops,
  cache rendered sprites, cull to the view.
- Plain modern JavaScript (ES2020 modules), no frameworks, no runtime dependencies.

## 1. How to work

- Source lives in `src/`. `npm run build` bundles to `dist/index.html` (standalone) and
  `dist/artifact.html` (claude.ai Artifact content). `npm run dev` serves the source at
  http://localhost:5173/. `npm test` runs `tests/*.test.mjs` with `node --test`.
  `node scripts/smoke.mjs [--src] [--mobile]` runs the game headless in Chromium and fails on
  any page error. Screenshots land in `screenshots/` (git-ignored).
- **Ownership:** each agent owns the files listed for it in §15. Do not edit files you do
  not own. If you need something from another module that is not in this contract, code
  defensively (`game.x?.y?.()`) and mention it in your final report.
- Files you do not own may still be stubs while you work. Code against the contract, not
  against the stub's behavior.
- Unit tests must not need a browser: **no module may touch `document`, `window`,
  `localStorage` or `navigator` at import time** (only inside functions/constructors that run
  in the browser), so logic modules import cleanly under `node --test`. Art modules may use
  `document` inside their functions.
- Every agent works in its own git worktree on its own branch (`agent/<name>`) and commits
  there. Before finishing: `npm test`, `npm run build`, `node scripts/smoke.mjs` must pass in
  your worktree (other modules may still be stubs there — that is expected).
- Comments explain why, not what. Keep functions small and named for what they do.

## 2. Architecture

`src/core/game.js` builds every system and runs one fixed 60 Hz step:

```
input.update → clock → entities (actors run controllers: player input, Lyra's behavior,
NPC schedules, creature AI) → objects → map → combat → spawner → plugins → brain →
lighting → particles → weather → bubbles → camera → save → audio → ui → input.endFrame
```

Rendering happens once per animation frame (`renderer.render`). Everything reaches other
systems through the `game` object:

| field | type | owner |
|---|---|---|
| `game.bus` | EventBus | core |
| `game.rng` | RNG (seeded) | core |
| `game.time` | real seconds since boot (animation clock) | core |
| `game.clock` | GameClock: day/night, weather | core |
| `game.settings`, `game.setSetting(k,v)`, `game.apiKey` | settings | core |
| `game.state` | 'boot' \| 'title' \| 'playing' \| 'sleeping' | core |
| `game.paused` | true while a pause/settings menu is open (world frozen) | ui sets |
| `game.flags` | story flags object (saved) | anyone |
| `game.atlas` | sprite registry | core + art |
| `game.map`, `game.objects`, `game.locations`, `game.pathfinder`, `game.spawns` | world | world |
| `game.entities` | EntityManager | core |
| `game.player`, `game.companion` | actors | combat/behavior |
| `game.combat`, `game.spawner` | | combat / characters |
| `game.interactions` | interaction finder | core |
| `game.camera`, `game.renderer`, `game.lighting`, `game.particles`, `game.bubbles`, `game.weather` | | render |
| `game.actions` | ActionRegistry | core |
| `game.plugins` | PluginRegistry | core |
| `game.brain` | Brain | brain |
| `game.runtime` | ClaudeRuntime (claude.ai capabilities) | core |
| `game.ui`, `game.input`, `game.audio`, `game.save` | | ui |
| `game.sleep(bed)` | sleep until 7 AM, reflection, autosave | core |
| `game.isBlockedTile(tx, ty, actor)` | map + objects collision | core |
| `window.__game` | the game, for tests and debugging | core |

A world is built once per page load (`newGame()` / `continueGame()` from the title). "Quit to
title" reloads the page, so modules do not need teardown code.

## 3. Space, time, constants

- `TILE = 16` world pixels. World is `WORLD_W × WORLD_H = 160 × 120` tiles.
- Entity `x, y` = the point between the feet, in world pixels. Sprites are drawn anchored
  there. `sortY = y` for depth sorting. `z` lifts the sprite (hops, bats).
- The renderer draws the world into a low-res buffer (about 240 px on the short side, integer
  upscale) and composites lighting, text and UI at full device resolution.
- `GameClock`: `t` (game seconds), `hour` (0–24 float), `day`, `phase`
  ('dawn' 5–7, 'day' 7–18, 'dusk' 18–20.5, 'night'), `daylight` (0..1), `isNight`,
  `weather {type: 'clear'|'cloudy'|'rain'|'fog', intensity 0..1}`, `timeString()`,
  `fullString()`, `skipTo(hour)`, `setWeather(type)`. One day = 900 real seconds.

## 4. Event bus

`game.bus.on(type, fn) → off`, `bus.on('*', (type, payload) => …)`, `bus.emit(type, payload)`.
Entities in payloads are live objects (never serialize them). **Payload shapes:**

| type | payload | emitted by |
|---|---|---|
| `booted` | `{}` | game |
| `game_start` | `{loaded}` | game |
| `settings_changed` | `{key, value}` | game |
| `entity_added` / `entity_removed` | `{entity}` | entities |
| `time_of_day` | `{phase, day, hour}` | clock |
| `new_day` | `{day}` | clock |
| `time_skip` | `{hours, day, hour}` | clock |
| `weather` | `{type}` | clock |
| `damage` | `{source, target, amount, kind: 'melee'|'bolt'|'arrow'|'bite'|'magic'|'fall', crit}` | combat |
| `death` | `{entity, killer}` | combat |
| `downed` | `{entity, by}` (player or Lyra knocked out) | combat |
| `revived` | `{entity, by}` | combat |
| `heal` | `{source, target, amount}` | combat |
| `attack` | `{attacker, kind, target}` (an attack started) | combat |
| `level_up` | `{entity, level}` | combat |
| `item_gained` | `{actor, itemId, qty, from}` (from: 'pickup'|'job'|'gift'|'loot'|'chest'|'trade'|'quest') | anyone giving items |
| `item_given` | `{from, to, itemId, qty}` (one actor handing items to another) | anyone |
| `item_used` | `{actor, itemId}` (ate, drank) | combat (useItem) |
| `door` | `{door, actor, open}` | objects |
| `interact` | `{actor, target}` | interactions |
| `harvest` | `{actor, object, itemId, qty}` (chop/mine/pick/fish catch) | objects/jobs |
| `enter_location` / `leave_location` | `{actor, location}` (player and Lyra only) | world (map/objects update) |
| `player_message` | `{text}` (the player spoke to Lyra) | brain |
| `speech` | `{speaker, text, target, kind: 'say'|'bark'|'shout'|'whisper'}` (anyone spoke aloud) | brain, npcs |
| `thought` | `{owner, text}` | mind |
| `emotion` | `{owner, name, intensity, cause}` (a notable emotion spike) | mind |
| `memory_added` | `{owner, memory}` | mind |
| `relationship_changed` | `{owner, personId, changes, reason}` | mind |
| `npc_meet` | `{a, b}` (two actors met for the first time) | mind (social) |
| `conversation` | `{a, b, lines: [{speaker, text}]}` (Lyra chatted with someone) | social plugin |
| `companion_action` | `{name, args, source, ok, message, t}` | actions |
| `directive_changed` | `{directive, previous}` | behavior |
| `stance_changed` | `{stance, previous}` | behavior |
| `job_started` / `job_progress` / `job_done` / `job_failed` | `{actor, job, progress?, result?, reason?}` | behavior |
| `quest` | `{id, stage, title, text}` | quest plugin |
| `npc_topic` | `{npc, topic, player}` (the player asked a villager about a topic) | npc |
| `trade` | `{npc, itemId, qty, price, bought: bool}` | ui |
| `hit_stop` | — (combat sets `game.hitStop = max(game.hitStop, seconds)` directly; the world freezes, rendering continues) | — |
| `player_sleep` / `player_wake` | `{bed}` / `{day, reflection}` | game |
| `ui_open` / `ui_close` | `{panel}` | ui |

## 5. Art and the atlas

`src/art/atlas.js` (`game.atlas`): `add(name, frames, {ox, oy, fps})`, `get(name)`,
`has(name)`, `frame(name, i)`, `draw(ctx, name, i, x, y, {flip, alpha, flash})`,
`drawAnim(ctx, name, time, x, y, opts)`, `setMeta/getMeta`. `(ox, oy)` is the anchor
(feet / base) inside the frame. Shared tools: `src/art/pixel.js` (canvas helpers, outline,
dither, flip, recolor, silhouette) and `src/art/palette.js` (the master palette — use it).

Style: 16 px tiles, characters about 16 × 24 px inside a 32 × 32 frame, 1 px dark outline
(`OUTLINE`), light from the upper left, 3–5 tone ramps, selective dithering, no pure black.

Sprite names (each art module registers its own; others draw by these names):

- Tiles (world agent): drawn by `map.drawGround`; names are internal to the world agent.
- Props (world agent): `prop:<objType>[:variant]`, e.g. `prop:tree_oak`, `prop:tree_pine`,
  `prop:stump`, `prop:rock`, `prop:ore_iron`, `prop:crystal`, `prop:herb`, `prop:moonpetal`,
  `prop:berry_bush`, `prop:crop:<stage>`, `prop:door:<open|closed>`, `prop:chest:<open|closed>`,
  `prop:bed`, `prop:campfire`, `prop:lamp`, `prop:sign`, `prop:well`, `prop:anvil`, `prop:forge`,
  `prop:table`, `prop:barrel`, `prop:crate`, `prop:fence`, `prop:journal`, `prop:altar`, ...
- Characters (characters agent): drawn only through `drawCharacter(ctx, atlas, key, anim, dir,
  time, x, y, opts)` from `src/art/characters_art.js`. Keys: `player`, `lyra`, every NPC id, and
  every species `spriteKey`. Anims: `idle walk attack cast hurt down work sit sleep`.
  Dirs: `down up left right`. `portrait(atlas, key, expression = 'neutral') → canvas`
  (48 × 48 head-and-shoulders, more detail than the walking sprite) for the UI; expressions
  `neutral happy sad angry surprised worried love sleepy` (at least Lyra has all of them;
  others may return neutral).
- Items (combat agent): `icon:<itemId>` 16 × 16 for every item in `entities/items.js`, plus
  `icon:unknown`. `itemIcon(atlas, id) → canvas` for the DOM UI.
- FX (render agent): `fx:slash`, `fx:bolt`, `fx:arrow`, `fx:spark`, `fx:heal`, icons for
  bubbles (`fx:icon:!`, `fx:icon:?`, `fx:icon:heart`, `fx:icon:zzz`, `fx:icon:anger`,
  `fx:icon:note`, `fx:icon:sweat`, `fx:icon:...`).

## 6. World

### Map (`src/world/map.js`, class `TileMap`)
`w, h, ground, deco, buildings`, `inBounds`, `tileAt`, `set`, `isSolidTile(tx, ty, actor)`
(walls, water, void; flyers ignore water), `isWater(tx, ty)`, `blocksProjectile(tx, ty)`,
`buildingAt(tx, ty) → building | null`, `isIndoors(px, py)`,
`drawGround(ctx, ox, oy, vw, vh, time)`, `drawRoofs(ctx, ox, oy, vw, vh, time, viewer)`
(the roof of the building the viewer stands in fades out), `update(dt)`.
Building: `{ id (= its location id), name, x, y, w, h (tiles), doorTiles: [{tx, ty}] }`.

### Objects (`src/world/objects.js`)
`WorldObject` fields: `id, objType, name, tx, ty, x, y` (anchor: bottom-center of base tile),
`solid, state, sortY`; methods `blocksTile(tx, ty, actor)`, `update(dt)`,
`draw(ctx, ox, oy, time)`, `getLight(time)`, `canInteract(actor)`, `interactLabel(actor)`,
`interact(actor)`, `serialize()`, `deserialize(d)`.

Harvestable objects also implement the **work API** used by Lyra's jobs and by the player:
`canWork(actor) → bool`, `work(actor, dt) → { done: bool, progress: 0..1, items?: [{id, qty}] }`
(call every step while working; returns items once when done), `workSeconds`.

`ObjectManager`: `add, remove, get(id), all(), update(dt), isBlockingTile(tx, ty, actor),
doorAt(tx, ty), inRadius(x, y, r, filter), nearest(typeOrFilter, x, y, r),
findByWord(word, x, y), inView(x, y, w, h, margin), serialize(), deserialize(list)`.

Object types (`objType`) and behavior:

| objType | notes |
|---|---|
| `door` | `open(actor) → bool`, `close(actor)`, `isOpen`, `locked`, `state.keyId`. Unlocks if the actor carries the key. Emits `door`. |
| `tree` | variants oak/pine. Work 3 s → 2–3 `wood`, becomes a stump, regrows after ~1 in-game day. The player's strike and heavy weaves fell it (`fell(dir, onLand)`, §31.3). |
| `rock` | → `stone`. `ore` (iron) → `iron_ore`. `crystal` → `crystal` (ruins only). Regrow slowly. |
| `herb` | → `herb`. `moonpetal` → `moonpetal`, only pickable at night (glows). `berry_bush` → `berries`. Regrow. |
| `crop` | Tobias's field. stages 0–3; stage 3 harvest → `turnip` or `wheat`; replants to 0; grows over time. |
| `chest` | `inventory` (an `Inventory`); interact opens the storage UI (`game.ui.openChest(chest)`). `home_chest`, `bandit_chest`. |
| `bed` | interact → `game.sleep(bed)`. `home_bed` (player), `lyra_bed`. |
| `campfire` / `hearth` | light source; cooking spot. `inn_hearth`, `camp_campfire`, `lake_campfire`. |
| `lamp` | light at night (auto-lit from dusk). Street lamps around the village. |
| `sign` | interact shows its text (`game.ui.toast` or a small dialog). `notice_board` gives hints. |
| `well`, `anvil`, `forge`, `table`, `chair`, `barrel`, `crate`, `fence`, `altar`, `shelf`, `tent`, `ruin_pillar`, `statue` | decor; some solid; forge/altar give light. Fences, barrels, crates, carts, signs, woodpiles, pots, sacks, hay and bushes break under the player's blows (`state.broken`, §31.3); `dummy` is the training dummy (§31.4). |
| `journal` | `maren_journal` in the deepest ruins room. Interact → player gets item `maren_journal`; emits `item_gained` and sets `game.flags.journal_found = true`. |
| `fishing_spot` | an invisible marker on the dock: preferred place for the `fish` job. |
| `window` | glows warm at night (light source), on building walls. |

### Locations (`src/world/locations.js`, already implemented)
`LocationIndex`: `all(), get(id), at(px, py), find(text), describe(loc)`. Location fields:
`{id, name, kind, bounds (tiles), center (px, walkable), description, danger 0..3, indoor,
aliases, parent}`. **Required ids** (other modules reference them):

| id | name | kind | where / notes |
|---|---|---|---|
| `hearthvale` | Hearthvale | village | center of the map |
| `town_square` | Town Square | square | well, notice board, lamps |
| `player_home` | Your Cottage | home (indoor) | `home_bed`, `lyra_bed`, `home_chest`, table |
| `ember_kettle` | The Ember Kettle | building (indoor) | inn of Elda; `inn_hearth`; aliases inn, tavern, kettle |
| `smithy` | Ironhand Smithy | building (indoor) | Bram; anvil, forge |
| `general_store` | Gale's Goods | building (indoor) | Garrick; aliases shop, store, market |
| `chapel` | Chapel of the Hearth | building (indoor) | Sister Aveline; altar, candles |
| `herbalist` | Fennick's Herbs | building (indoor) | Mira |
| `guardhouse` | Guardhouse | building (indoor) | Captain Rowan |
| `farmhouse` | Reed Farmhouse | building (indoor) | Tobias |
| `reed_farm` | Reed Farm | field | crops |
| `whisperwood` | Whisperwood | forest | north; trees, herbs, moonpetals, berries; wolves, boars, deer, rabbits |
| `stonecut_quarry` | Stonecut Quarry | field | northwest; rocks, iron ore; slimes |
| `bandit_camp` | Bandit Camp | camp | northeast; tents, `camp_campfire`, `bandit_chest` (holds `ruins_key`, coins, a potion) |
| `mirror_lake` | Mirror Lake | lake | east; dock with `fishing_spot`, `lake_campfire`; slimes on the shore |
| `sunken_ruins` | Sunken Ruins | ruins | southwest; walled; one entrance `ruins_gate` (door, locked, keyId `ruins_key`); skeletons, bats at night, crystals, `maren_journal` deepest inside |
| `south_meadow` | South Meadow | field | south; flowers, rabbits, slimes |
| `kings_road` | King's Road | road | roads linking everything |

### Pathfinding (`src/world/pathfind.js`)
`new Pathfinder(game)`; `find(sx, sy, gx, gy, {maxNodes = 6000, allowDoors = true, actor})`
→ `[{x, y}]` pixel waypoints (tile centers, last = goal) or `null`. Closed unlocked doors are
passable (with extra cost); locked doors are passable only when `actor` holds the key. 8-way
with no corner cutting, then smoothed with line-of-walk checks. Must finish in < 4 ms for a
cross-map path; cache per tile pair for a second if needed.

### Worldgen (`src/world/worldgen.js`)
`generateWorld(game, seed) → { map, objects, locations, spawns }` with
`spawns = { player: {x, y}, companion: {x, y}, npcs: [{id, x, y}], creatures: [{species, x, y, opts}],
spawnZones: [{ id, locationId, species: [names], max, night: bool|undefined, rect: {x, y, w, h} (tiles) }] }`.
The player and Lyra start on the road just outside their cottage door at 8 AM. Deterministic
for a seed. Hand-shaped layout (not random noise soup): roads, fences, gardens, flower beds,
a stream with a bridge, forest edges with undergrowth, lily pads, ruins with broken walls.

## 7. Entities

`src/entities/entity.js` (implemented): `Entity` and `Actor`. Actor fields used everywhere:
`id, name, kind, faction, hp, maxHp, atk, def, speed, level, xp, dir, facing {x,y}, state,
stateTime, animTime, lockTime, moveIntent {x,y}, speedMul, knock, invuln, flash, attackCd,
downed, inventory, controller, spriteKey, perceptionRadius, lastAttacker, lastAttackedAt,
flying, light, rootTime` (seconds rooted in place by Binding Light: no movement, can still act); methods `isAlive(), setState(state, lockSeconds), faceToward(x, y), faceDir(d),
getLight(), draw(), serialize(), deserialize()`. States: `idle walk attack cast hurt downed dead
work sit sleep`. Controllers set `moveIntent` (length ≤ 1); the base class moves with collision.
`FACTION_RELATIONS` / `factionRelation(a, b)` → 'ally' | 'neutral' | 'hostile'.

### Player (`src/entities/player.js`)
`new Player(game, {x, y})`, id `player`. Controls: move, `attack` (sword swing, short combo),
`dodge` (quick roll with i-frames, 0.8 s cooldown), `interact`. Walks over pickups to collect
them. When downed: fade, wake in the cottage bed at 50% HP, lose 10% of coins; emits `downed`.
`player.gold` is a number mirrored with the `coin` item (use the inventory's `coin` count as
the source of truth; `gold` is a getter).

### Companion (`src/entities/companion.js`)
`new Companion(game, {x, y})`, id `lyra`, faction `player`, `mind = new Mind(game, this)`,
`behavior = new Behavior(game, this)` (also her controller). Interact → opens the chat
(or revives her when downed). Ranged arcane bolts (glowing light), dagger when close,
heal spell. At 0 HP she is `downed`; the player revives her by interacting; after 60 s she
gets up alone at 15% HP. Round 14b: she can be killed by the finishing blow like any adult
(blood, V-7); dead, nothing of hers runs any more (§34.6). She is Lyra the person
(`game.companion`, `game.lyra`), not "whoever walks with you" (`game.party.holder`, §34.1).

### NPCs (`src/entities/npc.js`, `src/entities/npc_data.js`)
`new NPC(game, profile, {x, y})`. Required villagers:

| id | name | role | personality sketch |
|---|---|---|---|
| `bram` | Bram Ironhand | blacksmith | gruff, kind, widower; secretly writes poetry |
| `elda` | Elda Thornbury | innkeeper | warm, motherly, loves gossip; looks after Pip |
| `pip` | Pip | orphan child | curious, brave, adores Lyra's magic, follows the stray cat |
| `rowan` | Captain Rowan Vale | guard captain (faction `guard`, fights) | stern, dutiful, worried about the bandits |
| `mira` | Mira Fennick | herbalist | gentle, shy, sweet on Rowan |
| `tobias` | Tobias Reed | farmer | anxious, kind, fights boars off his turnips |
| `aveline` | Sister Aveline | keeper of the chapel | calm, wise; knew Maren and saw her head for the ruins |
| `garrick` | Garrick "Gale" Hale | merchant | cheerful haggler, knows the roads |

Profile schema (`NPC_PROFILES` entries):
```js
{ id, name, role, faction, appearance: {skin, hair, hairStyle, outfit, ...},
  personality: 'two sentences', traits: ['gruff', ...], age, voice: 'how they talk',
  home: 'smithy', work: 'smithy',
  schedule: [{ from: 6, to: 18, activity: 'work'|'wander'|'eat'|'sleep'|'socialize'|'patrol'|'pray'|'farm', at: 'locationId' }],
  facts: [{ id, text: 'something Lyra can learn', minFamiliarity: 0..100, topic: 'family'|'work'|'secret'|'village'|'maren'|... }],
  likes: ['iron_ore', ...], dislikes: [...], greetings: [...], lines: { day: [...], night: [...], rain: [...] },
  knows: { otherNpcId: 'what they think of them' }, shop?: { sells: [{id, price}], buys: {itemId: price} } }
```
`npc.profile`, `npc.role`, `npc.activity` (current schedule activity), `npc.opinionOfPlayer`
(0..100), `getDialogue(player) → { lines: [string], options: [{id, label}] }`,
`chooseOption(id, player) → { lines, options?, close?, open?: 'gift'|'shop' }`
(options include talk, give a gift, trade for shops, ask about Lyra / Maren / the village,
goodbye; asking about a topic emits `npc_topic {npc, topic, player}` — e.g. topic `maren`),
`receiveGift(itemId, giver) → { lines, liked: -1|0|1 }` (the UI removed the item already),
`say(text, {kind})` (bubble + `speech` event), `hears(speaker, text)` (optional reaction).
Shops: `profile.shop = { sells: [{id, price}], buys: { itemId: price } }`; the UI performs
trades with the `coin` item and emits `item_gained`. NPCs follow schedules with the
pathfinder, open doors, sleep at night, flee from monsters (guards fight), greet the player,
and react to Lyra.

### Creatures (`src/entities/monsters.js`, `src/entities/spawner.js`)
`SPECIES` table and `spawnCreature(game, species, x, y, opts) → Creature` (`.species`).
Species: `slime` (monster), `wolf` (monster, packs, more at night), `boar` (wildlife, charges
when hurt), `deer`, `rabbit` (wildlife, flee), `chicken`, `cat` (village, the stray Pip
follows; `cat` is never hostile), `bat` (monster, flying, ruins/night), `skeleton` (undead,
ruins), `bandit` (bandit, sword), `bandit_archer` (bandit, arrows), `bandit_chief` (bandit,
tougher, at the camp). Each: hp, atk, def, speed, xp, drops `[[itemId, chance, qty?]]`,
aggro radius, AI: idle/wander → notice → chase/attack (or flee) → leash back home.
Every creature instance exposes `creature.drops` (that list) and `creature.xpValue`, which
`combat.kill` uses for loot and experience, plus `creature.species`, `creature.home {x, y}`,
`creature.aggroRadius`, and `creature.threat` (0..3, how dangerous it is, for Lyra's targeting).
`Spawner(game, zones)` keeps zones populated (out of the player's view, respecting `night`).

### Combat (`src/entities/combat.js`)
```
isHostile(a, b)                     faction-based hostility (FACTION_RELATIONS)
melee(attacker, {target?, arc, range, damageMul}) → bool     swing in facing direction
shoot(attacker, tx, ty, kind = 'bolt'|'arrow', {damageMul, target}) → Projectile|null
castHeal(caster, target) → amount   (Lyra's spell: green particles, light flash, sound)
heal(source, target, amount) → amount
damage(source, target, amount, {kind, knockback, crit}) → dealt
kill(target, killer)                 death, xp to killer, loot drops, emits death
down(target, by) / revive(target, by, hpFraction)
useItem(actor, itemId) → bool        eat/drink: heals by item.heal, emits item_used
giveXp(actor, amount)                level ups (+maxHp, +atk), emits level_up
```
Damage feedback: flash, knockback, hit-stop (brief time freeze ≈ 50 ms on big hits),
`bubbles.number`, particles `hit`, camera shake when the player is hit, sounds.

### Items (`src/entities/items.js`, implemented)
`ITEMS`, `itemDef`, `itemName`, `resolveItemId(text)`, `Inventory` (`count has add remove
transfer list isEmpty describe serialize deserialize`). Item ids are a contract; the combat
agent may add items (`turnip`, `wheat` are needed by crops/cooking) but never renames.
Pickups: `dropItem(game, itemId, qty, x, y)` (`src/entities/pickups.js`).

## 8. Rendering (`src/render/*`, `src/core/camera.js`)

- `Renderer(game, canvas)`: `resize()`, `render(alpha, frameDt)`, `scale`, `dpr`,
  `buffer` (low-res canvas), `bufferToCss(bx, by)`, `worldToCss(wx, wy)` (for DOM overlays).
  Draw order: ground → shadows → y-sorted objects + entities (+ projectiles/pickups) → roofs →
  particles → upscale (with sub-pixel camera smoothing) → lighting (ambient by `clock.daylight`,
  warm point lights, additive glow) → weather overlay → bubbles/numbers/name tags (full res) →
  vignette. Title state: an animated scene behind the title UI.
- `Camera`: `x, y` (top-left, world px), `vw, vh`, `follow(e)`, `snap()`, `shake(s, t)`,
  `update(dt)`, `worldToScreen`, `screenToWorld`.
- `Lighting`: lights are **collected each frame** from entities/objects near the view through
  `getLight(time)`; `flash({x, y, r, color, intensity, duration})` for transient light.
- `Particles`: `emit(type, x, y, opts)`, `update(dt)`, `draw(ctx, ox, oy)`.
- `Bubbles`: `say(entity, text, {kind, duration})`, `thought(entity, text)`,
  `icon(entity, name)`, `number(x, y, text, color)`, `clear(entity)`, `update`, `draw`.
  Speech types out at `settings.textSpeed`; wraps to ≈ 26 characters; never overlaps the
  screen edge; Lyra's bubble is tinted with her arcane color.
- `Weather`: rain (streaks + splashes + darker ambient), fog layers, fireflies at night in the
  forest and meadow, falling leaves in the forest.

## 9. Lyra's mind (`src/ai/mind/*`)

`new Mind(game, owner)`; `owner.mind`. Public interface:

```
soul                 identity (see below); editable by the player in the Soul tab
emotions             { joy, sadness, fear, anger, trust, surprise, affection, curiosity, pride, embarrassment } 0..1, decaying
needs                { energy, hunger, social, fun, safety } 0..1 (1 = satisfied), drifting
memory               Memory store (below)
relationships        Relationships store (below)
goals                [{ id, text, priority 0..1, source: 'soul'|'player'|'self'|'quest', done }]
thoughts             [{ text, t, source }] newest last, capped (≈ 80)
diary                [{ day, text, t }] written at sleep
conversation         [{ role: 'player'|'lyra', text, t }] recent chat, capped (≈ 40)
knowledge            facts about places/things: [{ subject, text, t, source }]

update(dt)                         drift needs, decay emotions, periodic idle thoughts
perceive(event)                    (internal) bus events → appraisal → emotions/memories/relationships
addThought(text, source)           emits `thought`
feel(name, amount, cause)          bump an emotion (emits `emotion` when ≥ 0.25)
mood() → { label, valence -1..1, arousal 0..1, emoji }
remember(text, { importance 1..10, about: [ids], tags, type: 'event'|'fact'|'conversation'|'reflection', location }) → memory
recall(query, { limit = 6, about }) → memories (scored by relevance + importance + recency)
learn(subject, text, source)       add knowledge
addGoal(text, priority, source) / completeGoal(id)
describeState() → short paragraph: mood, needs, what she's doing, where (for prompts)
summary() → compact object for the UI header
serialize() / deserialize(d)       must stay under ≈ 150 KB (prune low-importance memories)
```

**Soul** (`soul.js`, default for Lyra; editable): `name, fullName, age, pronouns ('she/her'),
origin, backstory, appearance, personality (Big Five 0..1: openness, conscientiousness,
extraversion, agreeableness, neuroticism), values [], likes [], dislikes [], fears [], dreams [],
quirks [], speechStyle, secrets [{text, revealAtBond}]`, plus `limits [], family []` and `giftTastes`.
Lyra (docs/LORE.md §7 is canon): **Lyra Ambrel**, 24, a lumencrafter born in Hearthvale to old
parents (Hobb, 79, the lamplighter; Wenna, 76, the beekeeper), Maren Ashgrove's apprentice since
eleven. Maren vanished into the Sunken Ruins three months ago. Two days later Lyra and Hess found
the player in the Crown Ring on the Hollowcrown and carried them down. The player slept 81 days
and woke six days ago, and Lyra took the hearthwatch on them. Two days ago, wolves on the King's
Road, and the player stood beside her. Warm, nosy, teasing, plain; she lives for herself and
gives what she can spare. Hearthvale is her home: she never leaves it (§19.7). Secret: Bryn's
leg in the Weeping Cut. Her people (all eighteen villagers, Maren and Bryn) are seeded from
`soul.js` `LYRA_PEOPLE`; her life memories come from `STORY.lyraLife`.

**Memory**: episodic entries `{ id, t (game time), day, text, type, importance, about [ids],
location, tags, emotion, uses }`. Retrieval scoring = keyword overlap + entity match +
importance + recency (exponential decay by game days). Consolidation at sleep: prune
low-importance old entries, keep the important ones forever. Seeded with first memories.

**Relationships** (`relationships.js`, the data store behind the relationships plugin):
```
get(idOrName) → rel | null      ensure(entityOrId, {name, kind}) → rel
all() → rel[] (sorted by bond)  adjust(id, { affinity, trust, respect, familiarity, fear }, reason)
addNote(id, text, source)       setTag(id, tag, on = true)   setOpinion(id, text)
isFriend(entity) → bool         isEnemy(entity) → bool        bond(id) → { level 0..5, label, score }
```
`rel = { id, name, kind, role, affinity -100..100, trust 0..100, respect 0..100,
familiarity 0..100, fear 0..100, tags: ['friend'|'enemy'|'family'|'rival'|'crush'|'mentor'|...],
notes: [{ text, source: 'observed'|'told'|'player'|'self', t }], opinion: 'her own words',
firstMet, lastSeen, interactions, history: [short strings] }`.
Bond labels by score: Stranger, Acquaintance, Companion, Friend, Close friend, Kindred spirit.
**isFriend(e)** is the attack-mode filter: true for the player and Lyra; for anyone tagged
`friend`; for anyone with affinity ≥ 30; for villagers and guards unless tagged `enemy`;
false for anyone tagged `enemy`. Animals she has named or adopted (tag `pet`) are friends.
**isEnemy(e)**: tagged `enemy`, or affinity ≤ −40, or hostile faction.

**Perception**: the mind subscribes to the bus and appraises events: being hit (fear/anger,
attacker becomes enemy), the player being hit (anger, protectiveness), kills, heals given or
received (trust and affinity), gifts (likes/dislikes from soul), new people (npc_meet, first
impression memory), entering places (curiosity, place knowledge), night/rain (mood shifts),
doors, jobs done (pride), being revived ("you came back for me": large trust gain, importance 9).
Throttle: a burst of identical events makes one memory, not ten.

**Spontaneous thoughts**: every ≈ 25–45 s of play the mind may produce a thought from what is
around her (place, weather, people, needs, goals, a recalled memory). It is stored in
`thoughts`, emitted as `thought`, and — only when `settings.showThoughts` is on and no speech
bubble is showing — displayed with `game.bubbles.thought(owner, text)` at most once per ≈ 30 s.

**Quest arc (quest plugin).** Stages of quest id `maren`, each emitting
`quest {id: 'maren', stage, title, text}` and exposing `questPlugin.objective(ctx) → string`:
0 `settle` "Settle into Hearthvale — meet the villagers." → after Lyra has met 3 villagers or
day 2 begins, Lyra asks for help: 1 `ask_aveline` "Ask Sister Aveline about Maren." (done on
`npc_topic {npc: aveline, topic: 'maren'}` or Lyra talking to Aveline about Maren) →
2 `find_key` "The ruins gate is locked. The bandits northeast may have the key." (done on
`item_gained ruins_key` by the player or Lyra) → 3 `enter_ruins` "Search the Sunken Ruins."
(done on `enter_location sunken_ruins`) → 4 `find_journal` "Find a sign of Maren deep in the
ruins." (done on `item_gained maren_journal`) → 5 `read_journal` "Let Lyra read the journal."
(the `read_journal` action, or automatically when the player gives it to her) → 6 `waygate`
"Maren went north through the old waygate. To be continued…" (quest complete; Lyra's goals
update; a big emotional memory, importance 10).

## 10. Behavior (`src/ai/behavior/*`, `src/entities/companion.js`)

`new Behavior(game, actor)`; it is Lyra's controller (`update(actor, dt)`). Public interface:

```
directive            { type, ...params }  (current standing order)
stance               'attack' | 'defend' | 'passive'
setDirective(d) → { ok, message }   types:
   follow  { target: 'player'|id, distance: 'close'|'normal'|'far' }
   stay    { x, y } (hold position; default here)
   wait    { seconds, then: previousDirective }   (pause, then resume)
   goto    { target: ref (entity|location|object|'x,y'), then: 'stay'|'follow'|'return' }
   job     { job: jobId, amount, deliverTo: 'player'|'chest'|'keep', targetRef? }
   guard   { x, y, radius }  or { target: id }   (defend an area or a person)
   patrol  { points: [{x,y}] } or { location: id }
   explore { location: id }
   free    {}   (her own free will: wanders near you, gathers, chats, rests)
setStance(mode) → { ok, message }
focus(entityOrRef) → { ok, message }    attack a specific target now (refuses friends, see §12)
clearFocus()
retreat()                               disengage and regroup with the player
emote(name)                             wave | laugh | bow | dance | hug | think | sit | cheer | shrug | cry | angry
interactWith(objectOrEntity)            walk there and use it (doors, chests, beds, campfire)
status() → string                       "following you", "chopping wood (3/5)", "holding position"...
currentTarget → entity | null           who she is fighting
serialize() / deserialize(d)
```

Behavior runs a priority list every step: (1) downed/incapacitated, (2) survival (low HP:
drink a potion if she has one, heal herself, or fall back to the player), (3) support (heal
the player under 50% HP, 12 s cooldown), (4) combat per stance, (5) the directive,
(6) idle life (look around, comment, sit by fires, pick a flower). Movement uses the
pathfinder with door opening (she opens closed doors on her path and closes them behind her
indoors), stuck detection and re-pathing, and teleports to the player only when far away and
off-screen (> 30 tiles) while following.

**Stances.**
- `attack` (attack mode): engages **every creature that is not a friend** within ≈ 150 px of
  her (or of the guard point): hostile factions, bandits, wild animals, and anyone tagged
  `enemy`. Never targets anyone for whom `mind.relationships.isFriend(e)` is true. Keeps
  going until nothing is left, then resumes the directive. No permission asked.
- `defend` (default): fights hostiles that attack or approach the player or her (≈ 90 px),
  plus anything the player is fighting.
- `passive`: never attacks; keeps distance from threats; still heals.

**Combat AI**: prefers range (arcane bolt, 1.1 s cooldown, damage ≈ atk) at 40–110 px, kites
away from melee enemies, uses the dagger when cornered, picks targets by threat (attacking
the player > attacking her > closest), leads moving targets a little, shouts short barks.

**Jobs** (`jobs.js`): `chop_wood`, `gather_herbs` (herbs; moonpetals at night), `forage`
(berries + herbs), `mine_ore` (ore and stone; crystals in the ruins), `fish` (dock or any
shore), `farm` (help Tobias: harvest ripe crops), `cook` (at a campfire/hearth: raw_fish →
cooked_fish, 2 turnip → stew, 2 wheat → bread), `collect_loot` (pick up nearby pickups),
`patrol`, `guard`. Each job: find the nearest valid object (pathfinder), walk, work with the
work API and the `work` animation, repeat until `amount`, then deliver (`player`: walk to the
player and hand over with `item_given`; `chest`: put into `home_chest`; `keep`). Jobs emit
`job_started/progress/done/failed` and keep working through stance combat interruptions.
A job fails politely (reason in words) when nothing valid is reachable.

## 11. Plugins (`src/ai/plugins/*`)

Interface: see the header of `src/ai/plugins/registry.js`. Registered in
`src/ai/plugins/index.js` (fixed file names and export names):

| file | export | owner | provides |
|---|---|---|---|
| `core_commands.js` | `coreCommandsPlugin` | behavior | follow, stay, wait, goto, come_here, set_combat_mode, attack, retreat, guard, patrol, explore, free_will, emote, sit |
| `world_plugin.js` | `worldPlugin` | behavior | open_door, close_door, pick_up, give_item, use_item, interact, sleep |
| `jobs_plugin.js` | `jobsPlugin` | behavior | start_job, stop_job |
| `relationships_plugin.js` | `relationshipsPlugin` | mind | set_relationship, note_about |
| `memory_plugin.js` | `memoryPlugin` | mind | remember, forget |
| `feelings_plugin.js` | `feelingsPlugin` | mind | set_goal, complete_goal, express (an emotion, with bubble icon) |
| `social_plugin.js` | `socialPlugin` | mind | talk_to (walk to a person and converse; learns facts) |
| `quest_plugin.js` | `questPlugin` | mind | read_journal (Maren arc), quest stage tracking, objective text |

Each plugin also supplies `intents` for the offline brain and `promptContext` for Claude
(e.g. relationships: who is nearby and what she thinks of them; memory: recalled memories for
the player's message; quest: current objective). Keep every `promptContext` under ≈ 900 chars.

**Intent shape** (read by the brain's offline NLU, which tries plugin intents in registration
order on each clause of the player's message, then its own built-in intents):
```js
{
  id: 'rel.opinion',                                   // unique, '<plugin>.<name>'
  patterns: [/\bwhat do you think (?:of|about) (?<who>[\w' -]+)/i],
  command: false,       // true = an order (runs at once, before Claude is asked)
  confidence: 0.85,     // 0..1, default 0.85
  actions(m, ctx) { return [{ name: 'follow', args: { target: 'player', value: null, amount: null } }]; },  // optional
  answer(m, ctx, results) { return "Bram? Gruff as a bear, kind as one too."; },                           // optional
}
```
`m` is the RegExp match (named groups encouraged). `results` = the `{ ok, message }` list from
the actions just run (so the answer can report a refusal). `answer` returns Lyra's line in her
voice, or `null` to let the brain compose one. Patterns must be specific enough not to fire on
unrelated chat.

## 12. Action catalogue

All actions take `{ target, value, amount }` (strings / number / null). The registry
normalizes args. `run()` returns `{ ok, message }`; `message` is in Lyra's voice when it
explains a refusal or a problem ("I can't reach the ruins gate — it's locked.").

| action | target | value | amount | effect |
|---|---|---|---|---|
| `follow` | who (default player) | 'close'/'normal'/'far' | | directive follow |
| `stay` | place ref (optional) | | | hold position here (or go there and hold) |
| `wait` | | | seconds (default 30) | pause, then resume previous directive |
| `come_here` | | | | walk to the player, then follow |
| `goto` | place/person/object ref | then: 'stay'/'follow'/'return' | | travel there |
| `set_combat_mode` | | 'attack'/'defend'/'passive' | | stance |
| `attack` | who | | | focus a target now; **refuses** if `isFriend(target)` (says why). Every action requested by the player first passes her consent gate (§16.4) |
| `retreat` | | | | disengage, regroup with the player |
| `guard` | place/person (default here) | | radius px | guard directive |
| `patrol` | location (default current) | | | patrol directive |
| `explore` | location | | | explore directive |
| `free_will` | | | | directive free |
| `emote` | | emote name | | play an emote |
| `sit` | | | | sit down (or by the nearest fire/bench) |
| `open_door` / `close_door` | door ref (default nearest) | | | |
| `pick_up` | item name (optional) | | | collect nearby pickups |
| `give_item` | who | item | qty | walk over and hand items from her inventory |
| `use_item` | | item | | eat/drink from her inventory |
| `interact` | object ref | | | walk to an object and use it |
| `sleep` | | | | go to her bed and sleep (night) |
| `start_job` | deliver_to: 'player'/'chest'/'keep' | job id | amount | start a job |
| `stop_job` | | | | stop the current job |
| `talk_to` | who | topic | | walk over and converse (social plugin) |
| `set_relationship` | who | tag ('friend','enemy','rival','crush','family','pet', or '-tag' to remove) | affinity delta (−20..20) | relationship change |
| `note_about` | who | note text | | add a note about a person |
| `remember` | about who (optional) | text | importance 1..10 | store a memory |
| `forget` | | text to match | | drop a matching memory (she may refuse for important ones) |
| `set_goal` | | goal text | priority 0..1 | add a personal goal |
| `complete_goal` | | goal text/id | | mark done |
| `express` | | emotion name | intensity 0..1 | feel and show an emotion |
| `read_journal` | | | | read Maren's journal (if carried) |

## 13. Brain (`src/ai/brain/*`, `src/platform/claude_runtime.js`)

`game.brain`:
```
init()                                  pick a provider from settings and runtime
update(dt)                              barks (rate-limited), pending replies
handlePlayerMessage(text) → Promise<{ say, thought, actions, provider }>
reflect(reason = 'sleep') → Promise<{ diary, summary } | null>     end-of-day reflection
generateConversation(npc, topic) → Promise<{ lines: [{speaker:'lyra'|'npc', text}], learned: [string], affinity } | null>
llmAvailable() → bool
status() → { provider: 'claude.ai'|'api'|'local', label, busy, lastError, offline, reason, words }   (round 16: offline and why, §41.3)
serialize() / deserialize(d)
```

**Message flow.** Echo the player's line in the chat; emit `player_message`; Lyra faces the
player with a `…` thinking icon. The **offline NLU** runs first: if the message is a clear
command (confidence ≥ 0.8: "follow me", "attack mode", "stay here", "chop some wood"), the
actions run immediately and a short acknowledgement bark shows, so the game never waits on a
network call. If Claude is available, the message (plus what already ran) goes to Claude for
the real reply and any further actions; otherwise the offline mind composes the reply.

**Providers.**
1. `claude.ai` — `game.runtime.sample` (Artifact `sample` capability):
   `sample.json(prompt, { modelTier: settings.modelTier, cache: false, signal })`. Only ever
   called in response to a player action (a message, a sleep, a "talk to" order). Errors:
   `not_granted` / `sampling_disabled` / `not_declared` / `capability_*` → disable for the
   visit (`runtime.disable('sample')`) and say so once in the chat; `rate_limited` → offline
   reply plus a note; `refused` → in-character deflection; `invalid_json` → use `e.text` as
   plain speech if it looks like speech, else offline reply; `upstream_error` → offline reply.
   Never retry from a loop. No call waits longer than its limit (`callLimitMs`: 25 s for quick
   replies, 90 s for deeper thought): then it fails as `timeout` and the offline mind answers
   (round 16, §41.3 and §41.7).
2. `api` — the player's own key (self-hosted copies only; claude.ai blocks the network):
   load the official SDK lazily from `SDK_URL` (the release the author's browser ran with a real
   key, which sends it as `x-api-key`, §41.7) with `await import(url)` where `url` is a variable
   (so esbuild does not try to bundle it).
   `new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 0, timeout: 60000 })`:
   one try (and one plain second ask when the API refuses the request as malformed, §41.7),
   60 s at most, then the offline mind. The request (`requestBody` in
   `src/ai/brain/providers.js`) is the one every current model accepts: `{ model, max_tokens,
   system: [{ type: 'text', text: STABLE_SYSTEM, cache_control: { type: 'ephemeral' } }],
   messages: [{ role: 'user', content: contextAndMessage }], output_config: { format: {
   type: 'json_schema', schema } } }`, plus only what the Models API lists for the model:
   `output_config.effort: 'low'` where the model lists effort, the format left out where it
   lists no structured outputs, and `betas: ['server-side-fallback-2026-07-01'], fallbacks:
   'default'` (through `client.beta.messages.create`) where it lists allowed fallback models.
   Never tools or a forced `tool_choice` (a 400 on current models), never
   `temperature`/`top_p`/`top_k` or a `thinking` setting. Check `stop_reason === 'refusal'`
   before reading content; parse the first non-empty text block with `JSON.parse`.
   **The model** (round 16, §41.3): `settings.apiModel` is `'auto'` unless the player typed one.
   Automatic is the newest model the key may use from the Models API (`client.models.list()`,
   newest first) of the same family as `DEFAULT_SETTINGS.apiModel`, the family read at run time
   as that string up to its first digit; the string itself is the fallback when the list cannot
   be read. The choice is kept for the session; a model the key is refused is skipped. Settings
   saved without the round-16 marker (`settingsRev`) go back to automatic.
   Errors by class (`classifyApiError`): 401 → `auth` (that key is not used again until it
   changes); 403, or a 404 naming the model → `model_denied` (only that model is blocked; another
   model or key clears it; automatic skips it); 400 → `invalid_request`; 429 → `rate_limited`;
   connection → `connection`; a timeout → `timeout`. The notice is one plain sentence per code
   (`OFFLINE_WORDS`): never the API's raw JSON, never "check the model name" for a request the
   API did not accept. Keep the system prompt byte-stable (no timestamps) so it caches.
3. `local` — the offline mind: NLU + templated, personality- and mood-aware speech.

**Prompt** (`prompt.js`). Stable part: who Lyra is (soul), how she speaks, her values and
limits, the game world in brief, the action catalogue (`game.actions.catalogText()`), and the
output format. Dynamic part: time/weather/place, her state (`mind.describeState()`), HP of
both, current directive/stance/job, nearby people and creatures with ids, faction and her
relationship summary, her inventory, plugin `promptSections(message)` (recalled memories,
relationships, quest), the last ≈ 12 conversation turns, actions already executed, and the
player's message. Total under ≈ 12 KB. Lyra speaks in first person, 1–3 short sentences
(longer only when the player asks for a story), never mentions being an AI, a model, a game or
JSON, and keeps content PG-13 (romance, if the player pursues it and the bond is high, stays
tender and tasteful).

**Response JSON** (same for both Claude providers; validate and coerce everything):
```json
{
  "thought": "private inner monologue, 1-2 sentences",
  "say": "what she says aloud (may be empty)",
  "emotion": { "name": "joy|sadness|fear|anger|trust|surprise|affection|curiosity|pride|embarrassment|calm", "intensity": 0.0 },
  "actions": [ { "name": "set_combat_mode", "target": null, "value": "attack", "amount": null } ],
  "memories": [ { "text": "...", "importance": 5, "about": ["player"] } ],
  "relationships": [ { "person": "player", "affinity": 2, "trust": 1, "respect": 0, "note": "...", "tag": null, "opinion": null } ],
  "goal": null
}
```
(`RESPONSE_SCHEMA` for structured outputs: every object has `additionalProperties: false` and
lists all properties in `required`, using `null` types for optional values; numbers clamped
after parsing.)

**Offline mind.** `nlu.js`: normalize text, split multi-clause commands ("follow me and
attack anything"), match plugin intents + built-in patterns, extract targets (names, "me",
"that wolf", places, items, numbers, "5 wood"). Questions it answers from data: feelings
(emotions/needs), opinions ("what do you think of Bram?" → relationship opinion/notes),
memories ("do you remember…", "what happened today"), knowledge ("who is Aveline?", "where
is the smithy?"), status ("what are you doing?"), inventory, the time, her past (soul),
the quest. Small talk with variety (greetings, thanks, compliments, jokes, flirting handled
in character, insults handled in character with relationship effects). `speech_gen.js`:
templates with slots and variants keyed by personality, mood and bond, avoiding repeats.
**Barks**: short contextual lines on events (combat start, low HP, kills, new place, night,
rain, seeing a friend, finding loot, idle musings that reference real memories/goals); at most
one every ≈ 20 s, never over a chat reply.

**Reflection** (sleep): Claude (tier `default`) or the offline mind writes a diary entry
(first person, ≈ 80–150 words) from the day's most important memories, updates her opinion of
people she spent time with, consolidates memories, and may add a goal. The UI shows it.

**Voice.** If `settings.voice` is on: `runtime.tts.speak(text, { voice: settings.voiceName })`
for her chat replies (catch every rejection; `not_granted` → turn the setting off). When `tts`
is null, fall back to `speechSynthesis` with a female-sounding voice if available.

## 14. UI, input, audio, saving (`src/ui/*`, `src/core/input.js|audio.js|save.js`, `src/styles.css`)

**Visual identity.** Deep twilight indigo panels with warm ember light; arcane violet for
Lyra; healing green; danger coral. Display font "Pixelify Sans" (headings, HUD numbers,
buttons), body font "Alegreya Sans" (chat, diary, panels) with fallbacks
(`ui-rounded, system-ui, sans-serif`). Pixel-crisp 2 px borders, small shadows, no generic
rounded-card look. CSS tokens on `:root`; the game commits to a single dark look
(`color-scheme: dark`, explicit backgrounds). Respect `prefers-reduced-motion`.
Safe areas: HUD offsets use `env(safe-area-inset-*)`. Never use `alert/confirm/prompt`
(blocked in Artifacts): build confirmations into the UI.

**Screens and panels.**
- Title: game name, an animated scene behind, "Continue" (when a save exists), "New game",
  "Settings", "How to play"; a line showing which mind Lyra uses.
- HUD: player HP/XP, coins; Lyra's portrait with HP, mood emoji, current stance badge and
  status text ("following you · attack mode"); place name + clock + weather icon; the
  interact prompt ("E · Talk to Bram"); the quest objective; toasts.
- Command bar (always visible, also on mobile): Follow, Stay, Attack mode, Defend, Passive,
  Jobs ▾ (chop wood, gather herbs, fish, mine, forage, cook, collect loot), Talk. These call
  `game.actions.run(name, args, 'player')` and Lyra barks an acknowledgement.
- Chat (`ui.chat`: `open() close() toggle() isOpen() addMessage({from: 'player'|'lyra'|'system'|'npc', text, name}) setThinking(on)`):
  message log, text field, Send, mic button (dictation, see below), quick-reply chips.
  Opening it must not pause the world. Typing disables game keys (`input.enabled = false`).
- Lyra's Mind panel (`ui.openMind(tab)`): tabs **Now** (mood, emotions bars, needs, current
  thought stream, directive/stance/job), **People** (every relationship: portrait, bond label
  and bars, tags, opinion in her words, notes she knows; buttons to mark friend/enemy),
  **Memories** (searchable, importance stars, by day), **Diary**, **Goals**, **Soul**
  (identity fields, editable, with "restore default"), **Data** (export her mind as JSON via the
  `downloads` capability or copy to clipboard; import from a file; reset). This is "the place
  where she stores her information".
- NPC dialog (`ui.openDialog(npc)` / `closeDialog()`): portrait, name, role, lines, options.
  Shop trade view for Garrick/Elda/Bram.
- Inventory (`ui.openInventory()`): grid with icons, use/eat, give to Lyra (emits
  `item_given` from player to Lyra; she reacts), drop. Lyra's inventory side-by-side with
  "take" / "give".
- Chest (`ui.openChest(chest)`): move items between the player and the chest.
- Settings (`ui.openSettings()`): mind (auto / claude.ai / API key / offline) with status,
  claude.ai speed (quick/deeper), API key field (stored only in this browser, with a clear
  warning) and model, voice on/off + voice, music/sfx volume, text speed, thought bubbles,
  zoom, names (player, companion), cloud save, reduce motion, FPS, controls list, quit to title.
- **Interface size** (r13; the author: "on pc i feel that the hud is a little small"):
  with a mouse the HUD (cards, mission line, prompt, the weave bar), the chat and every
  panel are drawn at a zoom (`src/ui/ui_scale.js` `uiZoom`, CSS `zoom: var(--uiz)` on the
  HUD, chat and panel layers): Settings → Display → Interface size Small / Normal / Large
  = 1 / 1.2 / 1.45, times the window next to 1280×720 (0.8–1.35, so the HUD keeps its
  share of a big monitor), never wider than about a third of the window for the left
  column. Normal (the default) is larger than before; Small is the old size at 1280×720.
  Touch keeps 1 (Controls → Button size is the phone's; the row is greyed with touch and
  says so). Toasts and the coach stay at 1: they are placed by measured boxes, and the
  HUD's own measured layout divides by the zoom.
- Pause (`Esc`): resume, settings, save, quit to title. Sets `game.paused`.
- Notices (`src/ui/toast.js`) keep clear of the HUD, the speakers' bubbles, the player and
  Lyra, re-placed ten times a second; one at a time on a phone; a tap puts one away. With a
  mouse a notice is not a target at all (`.is-touch .toast` alone takes the pointer): a click
  over it reaches the world, so the sword and the right-button cast land where you click. A press
  on the stack holds it where it is until the press and its click are over (`Toasts.held`),
  so a notice never slides out from under the finger that is putting it away.
- `ui.toast(text, kind = 'info'|'good'|'warn'|'quest'|'lyra')`, `ui.setInteractPrompt(label)`,
  `ui.isModalOpen()`, `ui.fadeOut(s) / fadeIn(s)` (promises), `ui.showDiary(entry)`,
  `ui.update(dt)`, `ui.showTitle()`, `ui.init()`.

**Input** (`game.input`): `update(dt)`, `endFrame()`, `moveVector() → {x, y}` (keyboard,
gamepad left stick, touch joystick), `down(action)`, `pressed(action)`, `press(action)`
(from on-screen buttons), `setTouchVector(x, y)`, `enabled`. Actions: `up down left right
attack dodge interact talk mind inventory menu cmd1..cmd5`. Keys: WASD/arrows, J/Space attack,
K/Shift dodge, E interact, T/Enter talk, Tab/M mind, I inventory, Esc menu, 1–5 commands
(1 follow, 2 stay, 3 attack mode, 4 defend, 5 passive). Gamepad: A attack, B dodge, X
interact, Y talk, Start menu. Touch: left-half floating joystick; right-side buttons
(attack, dodge, interact, talk) sized ≥ 56 px; the command bar collapses into a radial menu
on small screens. Prevent page scroll, pinch zoom and long-press menus on the game surface.

**Audio** (`game.audio`): `unlock()`, `play(name, {x, y, volume, pitch})` (positional falloff
from the camera), `setMusic('title'|'day'|'night'|'combat'|'none')`, `applyVolumes()`,
`update(dt)` (switch music by state/time/combat). All synthesized: short SFX from oscillators
and noise with envelopes; music as gentle generative chord progressions (lute/pluck + pad)
for day, music-box + pad for night, low drums for combat, crossfaded.

**Saving** (`game.save`): `init()`, `hasSave()`, `save(reason)`, `load()`, `update(dt)`,
`exportMind() / importMind(json)`. Data = `game.serialize()`. Local: `localStorage[SAVE_KEY]`
(try/catch everything). Cloud (when `settings.cloudSave` and `runtime.db` + `runtime.user` are
available): document `data/users/<await user.id()>/save` (`{ data: <save json string>, savedAt }`,
< 256 KiB). Load picks the newer of local and cloud. Autosave locally every 60 s while
playing and on `player_sleep`, `quest`, `level_up`; cloud saves on sleep, manual save, and on
`visibilitychange` → hidden (at most once per 2 minutes, only if changed). Never write the API
key into a save.

## 15. Ownership

| agent | files |
|---|---|
| **world** | `src/world/tiles.js`, `map.js`, `objects.js`, `pathfind.js`, `worldgen.js`, `src/art/tiles_art.js`, `src/art/props_art.js`, `tests/world.test.mjs` |
| **characters** | `src/art/characters_art.js`, `src/entities/npc.js`, `src/entities/npc_data.js`, `src/entities/monsters.js`, `src/entities/spawner.js`, `tests/characters.test.mjs` |
| **combat** | `src/entities/player.js`, `combat.js`, `projectiles.js`, `pickups.js`, `items.js` (add only), `src/art/items_art.js`, `tests/combat.test.mjs` |
| **render** | `src/render/renderer.js`, `lighting.js`, `particles.js`, `bubbles.js`, `weather.js`, `src/core/camera.js`, `src/art/fx_art.js` |
| **mind** | `src/ai/mind/*` (mind, soul, emotions, needs, memory, relationships, goals, perception), plugins `relationships_plugin.js`, `memory_plugin.js`, `feelings_plugin.js`, `social_plugin.js`, `quest_plugin.js`, `tests/mind.test.mjs` |
| **behavior** | `src/entities/companion.js`, `src/ai/behavior/*` (behavior, steering, jobs, combat_ai), plugins `core_commands.js`, `world_plugin.js`, `jobs_plugin.js`, `tests/behavior.test.mjs` |
| **brain** | `src/ai/brain/*` except `actions.js` (brain, local_brain, nlu, speech_gen, claude_brain, providers, prompt), `src/platform/claude_runtime.js` (extend only), `tests/brain.test.mjs` |
| **ui** | `src/ui/*`, `src/core/input.js`, `src/core/audio.js`, `src/core/save.js`, `src/styles.css`, `tests/ui.test.mjs` |
| **lead (integration)** | everything else: `src/core/game.js`, `events.js`, `entity.js`, `manager.js`, `interact.js`, `registry.js`, `actions.js`, `resolve.js`, `locations.js`, `atlas.js`, `pixel.js`, `palette.js` (append-only for others), build/test scripts, docs |

Round-2 additions (§16–§18): **autonomy** (a new agent) owns `src/ai/mind/autonomy.js` (and
any `src/ai/mind/autonomy_*.js`), `src/ai/plugins/autonomy_plugin.js`, `tests/autonomy.test.mjs`;
**mind** also owns `src/lore/*` and wires `mind.autonomy = new Autonomy(mind, game)` plus its
delegates into the Mind facade; **behavior** owns the new directives and the actions
`flee`, `keep_distance`, `bind`, `warn`, `wait_outside` (in `core_commands.js`); **combat**
owns friendly fire and crimes; **characters** owns villager reactions to crimes;
**brain** owns the consent-aware message flow, the memory-aware prompt and Claude tools;
**ui** owns the trust/fear/companionship display, the new Mind tabs and memory chips;
**world** adds `lyra_inn_bed`.

---

## 16. Lyra lives for herself

The author's words, which every module serves: *"She is there for herself to live, to choose
every single choice for the better life of Lyra. If she senses that my choices are wrong, if
she senses that I'm trying to do something that would hurt her, if I want to do something and
she doesn't trust me, if she fears for her life, she will do what she needs to: stop me, run
away, or just leave me."*

So: Lyra is not an assistant, a servant, a bodyguard or a quest-giver. She is a person living
her own life in Hearthvale. She travels with the player because she chose to (she owes them
for the wolves, she is curious about them, two are safer than one while she looks for Maren),
and only for as long as that stays good for her. Standing orders still work — once she has
agreed to attack mode she fights without asking per enemy — but agreeing is her decision.

### 16.1 Her own life (mind: `mind.agenda`)

- **Long-term goals** with weights: stay alive; find Maren; earn her keep (coin); keep the
  people she loves safe; grow her magic; belong somewhere; small joys (moonpetals, stars, honey
  cakes, rain on roofs). These, her needs (§9) and her values drive every decision.
- **A daily plan**, made each morning and revised when things change:
  `mind.agenda.today = [{ from, to, activity, at: locationId, why }]` — e.g. gather herbs for
  Mira for coin in the morning, follow a lead about Maren after noon, supper at the Ember
  Kettle, the evening free. With the player around she proposes ("I'm helping Mira this
  morning. Come if you like."), or simply goes. `mind.agenda.purse` — her own coin.
- **Where she sleeps**: `lyra_bed` in the cottage while she trusts the player (trust ≥ 50 and
  fear ≤ 20); otherwise a rented room at the Ember Kettle (`lyra_inn_bed`).

### 16.2 How she sees the player (mind)

- From her relationship with the player: `trust`, `affinity`, `respect`, `fear` (§9).
- `mind.ledger` — what she has seen the player do: `[{ t, day, deed, severity -3..+3, text,
  victimId }]`. Deeds and default severity: `protected_lyra` +2 (killed something attacking
  her), `revived_lyra` +3, `gift_liked` +1, `gift_loved` +2, `gift_disliked` −1,
  `kept_promise` +2, `broke_promise` −2, `respected_refusal` +1 (didn't push after a no),
  `pushed_after_refusal` −1 (repeated a refused request within 60 s), `kindness` +1
  (gifts/help to villagers, sparing a fleeing creature), `reckless_order` −1 (her HP fell under
  30% in a fight the player ordered), `hit_lyra_accident` −0.5, `hit_lyra` −3,
  `downed_lyra` (the player knocked her out) −10, `abandoned_downed` −3 (left her knocked out:
  walked > 20 tiles away or 45 s without reviving), `killed_harmless` −1 (rabbit, deer,
  chicken, cat — 0 if she agreed it was for food), `attacked_villager` −3, `downed_villager` −5,
  `attacked_guard` −2, `stole` −2, `lied` −2 (Claude may record it). Each deed shifts trust,
  affinity, respect and fear (weighted by her personality and how much she already trusts),
  is remembered (importance by severity), and may change her companionship state.
- **Telling an accident from an attack** when the player's sword hits her: an accident if a
  hostile creature is within 48 px of her and it's the first hit in 8 s; otherwise deliberate.
- **16.2a In a boss fight** (round 16, §41.3; `src/ai/boss_forgive.js`): the first two stray
  sword hits near the boss (within 7 tiles of her or the player) are accidents too, for her and
  for any grown companion (a villager companion then says "Watch the blade!" and stays). More
  blows are judged by the rule above: the ledger, trust, self-defence, leaving. A weave aimed at
  her is never a stray. The rule only widens the accident side; it never skips the rule.

### 16.3 Companionship state (mind: `mind.companionship`, plugin `autonomy`)

`together` → travels with the player by choice · `wary` → still together but guarded: keeps
her distance, refuses risky requests, watches the player · `apart` → living her own life for
now (her choice or agreed), friendly, may rejoin · `left` → she broke off after being hurt or
betrayed: avoids the player, rejoins only after amends (an apology she believes, trust ≥ 35,
fear ≤ 30, and at least one in-game day) · `gone` → permanent: the player knocked her out
(`downed_lyra`), knocked out a villager she cares about (affinity ≥ 30), or repeated grave
violence after she warned them. She walks away along the King's Road and leaves the world;
`game.flags.lyra_gone = { day, reason }`; a farewell memory and a last diary entry stay.

`mind.setCompanionship(state, reason)` emits `companionship_changed {state, previous, reason}`.
`mind.reconsider()` runs after every ledger entry and every in-game hour: together ↔ wary
(trust < 25 or fear > 35), → left (fear > 60, trust < 10, or a grave deed), → apart by her
plans, left → apart after amends, → gone on the gone criteria. She says why, in her voice.

### 16.4 Every order is a request (mind: `mind.evaluateRequest`; core: the consent gate)

`game.actions.run(name, args, 'player')` passes the **consent gate** first
(`game.actions.setConsentGate(fn)`, installed by the autonomy plugin). The gate calls
`mind.evaluateRequest({ action, args, source })` →
`{ decision: 'accept'|'accept_conditional'|'counter'|'refuse'|'refuse_and_act', reasons: [string],
message, condition?, counter?: {name, args}, score }`. Only `accept` / `accept_conditional`
run the action; otherwise `run()` returns `{ ok: false, refused: true, verdict, message }`.
Sources: `'player'` (HUD, hotkeys, commands parsed from the player's message) is gated;
`'claude'` (her own choice, reached with Claude), `'self'` (her autonomy) and `'local'`
(internal effects) are not. Actions that ask nothing of her are registered `ungated: true`
(remember, forget, note_about, express, set_goal, complete_goal, read_journal...).

Weights (each adds a signed amount and a reason):
- **Trust, affinity and fear of the player** — the base willingness. Wary: stricter. Left /
  gone: refuses everything but talk. Apart: accepts invitations when she is free and trusts.
- **Risk to her** — for fighting, guarding, patrolling, exploring and going places: location
  danger, the threat of nearby enemies against her HP and level, night, weather, how her last
  fights went. High risk is refused unless trust is very high or it serves her own goals.
- **Values** — never harms the innocent, friends, villagers or pets; won't steal; hunting
  harmless animals only when food is needed and she agrees; won't abandon someone she loves.
- **Needs** — exhausted (energy < 0.2): no work, no exploring; starving: "after I eat";
  badly hurt: no fights.
- **Her goals and what's in it for her** — helps find Maren: +; offered coin or a fair share
  (the player can offer: "I'll pay you 10 coins" → `args.amount` on the request, or the brain
  detects the offer): +; pointless or boring: −.
- **Pushing** — the same request again within 60 s of a refusal: irritation, and the
  `pushed_after_refusal` deed.
Outcomes come back with a line in her voice: "Fine. Half the wood is mine." / "Not tonight —
I can barely stand." / "Walk into a camp of crossbows first? No. Find someone else."

### 16.5 Self-preservation (behavior enforces; overrides every order)

- In a fight at HP < 30% she disengages and retreats to safety even in attack mode, unless
  someone she loves (affinity ≥ 70) is downed beside her and she judges she can cover them.
- She will not enter a place whose risk is above her threshold: she waits outside
  (`wait_outside`) and says so.
- Critical needs (exhaustion, starvation) make her stop and tend to herself.
- `self_defense`: whoever attacks her is a valid target, **including the player**.

### 16.6 When the player is the danger (mind decides, behavior acts)

- First deliberate hit while trust is still fair: shock and a warning ("What are you doing?!"),
  she steps out of reach (`keep_distance`), state → wary.
- Hit again, or trust already low: she **binds** the player (Binding Light: roots the target for
  3 s, 20 s cooldown) and flees or fights back by personality and fear; state → left.
- **She fights back** (r8; the author: "she can fight me until I die — something cooler").
  Coming at her again, meaning it, she weighs it once by her state (`autonomy.fightWorth`:
  how hurt she is, fear, anger, how badly she is outmatched, whether help is near, her
  nature) and either binds and runs to her people (above), or **stands and fights** with
  everything she has (behavior's fight-back): the Stillring first, quicker and harder bolts,
  staff strikes when they close in, cover and her own healing (and a potion) when hurt,
  and she shouts for the watch until someone comes. Going at her like that is assault: the
  player is wanted, so the watch and Hess fight them on her call. Badly hurt mid-fight she
  weighs it again (a last stand, or she breaks off and runs). It ends when they fall: she
  never finishes them (a hit-stop on the blow that drops them; "It's over. Lie still."),
  holds back from the rescue and sends for Mira and the watch (who carry them off), and
  comes herself only if nobody does and their time runs short (LORE §7: she never leaves a
  living person to die). Afterwards she is `gone` from them; the deed (`lethal_attack`),
  her memory, her diary and the village's rumors keep it. Accidents never start it.
- The player knocks her out: when she comes to, she leaves for good (`gone`).
- The player attacks a villager or guard: she shouts a warning, then binds the player, steps
  between, and reports to the guards; trust crashes; knocking out someone she cares about →
  `gone`, anyone else → `left`.
- The player leaves her knocked out: `abandoned_downed`; if she wakes alone she remembers it.
- She runs to safety (`flee`): the guards, the inn, the chapel — away from whoever threatens
  her, breaking line of sight, until safe.

### 16.7 Combat and villagers (combat, characters)

- **Friendly fire**: the player's sword hits every actor in its arc (Lyra and villagers
  included) — the player can do wrong. Lyra's movement avoids standing in the player's swing.
- **Villagers are never killed**: at 0 HP they are knocked out (downed) for 30 s, then get up.
- **Crimes**: damaging a villager or guard sets `player.crime = { level, until }` (assault 90 s;
  knocking someone out: the rest of the day) and emits `crime {actor, victim, kind:
  'assault'|'knockout'}`. While a crime is active, guards are hostile to the player
  (`combat.isHostile(guard, player)` → true). Who *acts* on it is who knows it (§29.4): those
  who saw it flee and shout, their `opinionOfPlayer` drops and they greet the player coldly
  for the day; a watchman strikes only once he knows (saw it, came and saw, or was told);
  everyone else hears of it by meeting someone who knows (§29.2), not on the wind.

### 16.8 Her initiative

She does not wait to be told. From her plan and feelings she announces decisions and makes
requests of the player ("I'm going to the inn. I'm done for today." / "Buy me a honey cake and
I'll forgive the mud."). A request the player agrees to becomes a **promise** tracked in
`mind.promises` (kept/broken feeds the ledger). Offline lines come from templates; Claude is
used only when the player is talking to her (the claude.ai `sample` rules allow calls only on
the player's actions).

### 16.9 New actions

| action | target | value | amount | effect | owner |
|---|---|---|---|---|---|
| `leave_player` | | 'apart'/'left'/'gone' | | she stops traveling with the player (her decision) | mind (autonomy) |
| `rejoin` | | | | travel with the player again (only when she wants to) | mind (autonomy) |
| `set_plan` | | activity or plan text | | change her plan for today | mind (autonomy) |
| `request` | | what she asks of the player | | she asks; tracked as a promise if accepted | mind (autonomy) |
| `promise` | | text | | record a promise (hers or the player's) | mind (autonomy) |
| `flee` | from (default the threat) | to (location) | | run to safety | behavior |
| `keep_distance` | from (default player) | | tiles | keep away | behavior |
| `bind` | who | | | Binding Light: roots the target 3 s | behavior |
| `warn` | who | text | | a sharp warning (bubble, memory) | behavior |
| `wait_outside` | place | | | wait near the entrance instead of going in | behavior |

New directive types (behavior): `independent {plan}` (her own day from `mind.agenda.today`:
walk, work jobs for coin, eat, rest, visit friends, study, follow leads, sleep in her bed),
`flee {from, to}`, `leave {mode}` (for `gone`: walk off the map along the King's Road and
despawn), `keep_away {from, tiles}`, `wait_outside {location}`. New stance: `self_defense`.

New events: `companionship_changed`, `request_evaluated {action, args, verdict}`,
`deed {deed, severity, text, victim}`, `crime`, `promise {text, by, state}`, `plan_changed`.

### 16.10 What Claude is told

The stable rules frame her as herself (above), not a helper. The dynamic context adds her
companionship state, trust/fear/affinity toward the player, the last deeds from the ledger, her
plan for today, open promises, and — for any request in the player's message — the gate's
verdict as "your gut says: …, because …". Claude decides; its actions run with source
`'claude'`. The UI never presents her as a tool: the command bar asks, she answers.

### 16.11 Her proposals, followed through (`src/ai/mind/autonomy_outing.js`; the author: "she goes there, and the second she reaches it, she comes back following me")

"Come with me to the chapel? Sister Aveline knew Maren." is a plan of hers, not an order to
the player's feet. Her request carries `{ at, npc, topic, lead: true, why }`; the player's
yes ("lets go", "ok", "sure, lead the way": the brain's `_goingAlong`, which takes the whole
message as one answer, never as `follow`) is the player's promise, and the promise starts
an **outing** (`autonomy.outings`):

- `go` — she leads the way there (`goto … then stay`). A guide waits for the one she is
  guiding: 13 tiles behind and she stops and says so; within 7 she walks on; after 70 s she
  goes on alone (it was always her errand) and remembers that they didn't come.
- `find` — the person it is about, if they are up and about (`available`); otherwise she
  waits for them (up to 1.5 h) and says so, then gives up for today.
- `talk` — the talk it was about: the social plugin's `talk_to` (Claude writes it when it
  is to hand and the outing was agreed in a Claude chat), the `conversation` event the Maren
  arc listens for (a chat about the weather is not it). Retried up to 3 times.
- `after` — what she heard settles (the arc's own lines are said first), then she carries
  on with **her own life**: her open agenda (§16.12) chooses what next — a while alone with
  it, her mother, the player's company — said in her voice ("I'm glad you were there. Now I
  need a while. Mam should hear it from me.").

Nothing in it snaps her back to following. A `goto`/`follow` from a reply is overridden by
her plan while it runs (Claude is told so: "the game carries it out; do not use goto or
follow for it"). She comes back to the player only if she chooses to (her agenda picks
their company) or if they ask and she agrees (the consent gate weighs it, and an outing in
hand weighs against): then the outing is dropped and becomes **unfinished business**. The
player's promise is kept when they were there. Left/gone ends it. Saved (a talk cut by the
save starts again from finding the person). Her yes is said once: the reply adds no
generic line after the outing's own.

### 16.12 Her open agenda (`src/ai/mind/autonomy_open.js`; the author: "not only those 5 criteria")

Her day is still planned each morning from a handful of factors (§16.1); her choices in
the moment draw on everything she has going on, weighed (`openAgenda(view)`, sorted, ids
`a1…`):

| kind | what | weighs |
|---|---|---|
| `want` | what she wants today: food, rest, coin, a small joy (stars, the fire in the rain, a honey cake), a while alone with hard news | her needs, mood, nerves, the weather, the hour |
| `unfinished` | unfinished business: a talk she never had, a call she was sent | older is heavier (a week, then it lapses); Maren weighs more |
| `person` | people she cares about (affinity ≥ 35): not seen today, grieving, Mam and Da | family more; the grieving most; after hard news, family |
| `said` | what she said she'd do: her open promises | steady |
| `company` | the player's company | only while she wants it (trust, fear, worth §19.4) |
| `plan` | her plan as it stands | steady, low |

A day's small randomness keeps two days apart. `chooseNext` picks for her offline; with
Claude in a chat, the list goes into her prompt with its ids, and Claude may choose one by
`set_plan "a2"` (the game turns it into an ordinary plan block, or an outing for
unfinished business with a person). Saved: `autonomy.unfinished`.

### 16.13 Hate means distance, not jitter (`src/ai/behavior/own_life.js`; the author: "she tries to get away from me, but she wants to come back… literally moving in place")

Measured first: a Lyra who had left the player, with the player standing where her day took
her, turned back on herself 161 times in 90 s (avoiding stepped her out, her day walked her
back in). Now one owner decides her feet (own_life), weighing both at once, with
hysteresis:

- **left / gone**: she steps clear until 3 tiles past the distance she keeps (her own day
  avoids them by 8 tiles left, 10 gone), to a spot she keeps until they close on it; never walks toward them inside 7 tiles; does
  her day from a spot clear of them or waits it out where she stands. If they walk at her,
  she keeps stepping away; she never turns back toward them. While she holds off, the spot
  she holds off at must stay clear of them and the way there must not lead toward them;
  once her stepping clear has put them between her and it, she waits where she stands. Her
  actual steps count, not only where she means to go: a way that bends back toward them
  (round a house, along the shore) inside 7 tiles stops her, and she waits it out there.
- **flee** commits to its break-away and finds another safety (or just away) when the way
  runs past the player.
- **wary** and afraid (fear ≥ 25 or affinity ≤ −30): she trails at a steady distance
  (`keep_away` that follows, 4–8 tiles by fear) instead of `follow far`; she returns to
  `follow far` only below fear 15 and above affinity −20.

Reversals in the same scenes: 0–4. Played in Chromium (20 chase-then-stand trials on both
phone sizes): 0–2 turns once the player stands (13 before the last two rules), a few more
while she is chased into a corner such as the lake shore.

## 17. Memory and lore

### 17.1 The story (`src/lore/story.js`, `src/lore/lorebook.js`)

The author is writing the world's story and Lyra's life. Until it arrives `STORY.placeholder`
is true and holds a short placeholder; the structure below must not change, so the real story
drops in without code changes:

```js
export const STORY = {
  placeholder: true, title, premise,
  world:    [{ id, title, text, tags, aliases, knownBy: ['lyra'|'everyone'|npcId], secret }],
  timeline: [{ id, when, title, text, tags }],
  places:   [{ id, locationId, title, text, tags, knownBy }],
  people:   [{ id, npcId, name, title, text, tags, knownBy }],
  lyraLife: [{ id, age, title, text, people, places, feeling, importance }],  // birth → today
  mysteries:[{ id, question, clues: [{ text, foundAt }], truth }],          // truth hidden from her
}
```
`Lorebook(STORY)`: `get(id)`, `all()`, `search(query, {limit, knownBy})`, `knownBy(actorId)`.

### 17.2 Her memory (`src/ai/mind/*`)

Four stores, one index — Claude never receives everything, only what fits the moment:
- **Life** (autobiographical): seeded from `STORY.lyraLife` (or her soul while the story is a
  placeholder); never pruned.
- **Episodes**: what happened since the game began (§9 memory).
- **Knowledge**: `{ id, subject, text, kind: 'fact'|'lore'|'theory'|'rumor', source: 'lore'|'told'|
  'observed'|'player'|'inferred', confidence, about, loreId, t }` — from lore she knows, what
  villagers tell her, what she sees, what the player says, and her own theories.
- **People**: dossiers assembled on demand from relationships + knowledge + episodes.

`mind.index`: inverted index with entity linking (names, aliases, places, items) over all four;
scored by BM25 + importance + recency + emotional weight + activation (recently recalled) +
association spread (items sharing people/places with the top hits get a smaller boost).

`mind.workingMemory`: ≤ 12 active items with decaying activation, refreshed by perception
triggers (entering a place, seeing a person, an item, a topic in conversation). Strong
associations surface as **reminiscences** — a thought or a bark ("This lake… Maren swore the
fish here could hear you.") — rate-limited.

API: `mind.recallContext(text, { budget = 3500 })` → `{ text, items: [{ id, store, label }] }`
(grouped: on her mind now, memories, what she knows, the people involved, her past — deduped,
truncated, under budget); `mind.recall(query, opts)`; `mind.dossier(personRef)`;
`mind.loreLookup(topic)`; `mind.learn(subject, text, opts)`.

Learning lore: entries `knownBy` an NPC can be learned by talking to them (`talk_to`, social
plugin); place entries when she arrives; item entries when she reads (the journal).
Theories she forms (Claude's `knowledge` with kind 'theory') are kept as her beliefs, never as
facts.

### 17.3 Brain and UI

- The prompt uses `mind.recallContext(message)` and working memory instead of raw dumps.
- Response JSON gains `"used_memories": [ids]` and `"knowledge": [{ "subject", "text", "kind" }]`.
  The chat shows small "remembered …" chips under her reply for the memories she used.
- Claude tools when the view supports them (`sample.limits().tools`): `recall(query)`,
  `about_person(name)`, `lore(topic)` — read-only, small results. Without tools, only the
  pre-selected context is sent.
- Mind panel: new tabs **Knowledge** (by subject; facts, lore, theories, rumors, with sources)
  and **Her life** (timeline from birth), and a **You and her** section (trust, fear,
  affinity, respect, companionship state, what she has seen you do, promises).

### 17.4 She edits her own memory

Her memory is hers to tend, like a person's: she rewrites how she remembers things when she
learns more, corrects facts that turned out wrong, lets small things fade, sharpens what
matters, and forgets what she chooses to forget — for her own reasons.

- **Edits keep their history.** Every memory and knowledge entry can carry
  `history: [{ t, text, importance, why }]` (earlier versions) and `edited: true`; nothing is
  silently overwritten, so the UI can show "she used to remember it as…".
- **Actions** (her own when she runs them; when the player asks, they are requests she
  weighs like any other — §16.4):
  | action | target | value | amount | effect |
  |---|---|---|---|---|
  | `edit_memory` | memory id or words that find it | how she remembers it now | new importance 1..10 (optional) | rewrite or reframe a memory, keeping the old version in history |
  | `forget` | | words that find it | | let a memory go (exists; she refuses for things that protect her) |
  | `update_knowledge` | subject or knowledge id | the corrected text | confidence 0..1 | correct or update a fact, rumor or theory |
  | `retract_knowledge` | subject or knowledge id | why | | drop a fact or theory she now believes is wrong |
  Life memories (her past before the game) can be reframed but never forgotten.
- **Who edits:** Claude, through the response JSON field
  `"memory_edits": [{ "id", "op": "update"|"reweight"|"forget"|"retract", "text", "importance", "why" }]`
  (ids from the recall context it was given); the offline mind at sleep (merge duplicates of
  the day into one memory, let trivial ones fade, update facts superseded by newer
  knowledge, reframe the day's events through her new opinions); the autonomy module
  (reconciliation and hurt change how she remembers people — or don't, if it is not worth it
  to her).
- **The player cannot edit her mind directly** in the Mind panel. Asking her ("please forget
  that I hit you", "remember it differently") is a request: she may agree, refuse ("No. I
  remember that for a reason."), or reframe it her own way. The Memories tab shows an
  "edited" mark with her earlier version and her reason.

## 18. The 2D look

Stay 2D pixel art. Take the mood, not the medium, of low-res "lost console game" reels:
- Night is dark (cool blue, most of the frame deep) and **one or two warm practical lights**
  per scene carry it — windows, lamps, campfires, the forge, Lyra's staff — each with a soft
  bloom halo. Day is bright and warm-neutral.
- Smooth, shaded surfaces with relief (soft gradients, highlights and shadows on stone, wood,
  grass and water) instead of flat, blocky single-color tiles.
- Fog for depth, wet/glossy ground in rain that reflects lights, mirror-like water.
- After the upscale: a faint ordered dither (±2 levels) and a soft vignette. Text is always
  drawn at full resolution, never pixelated with the scene.

## 19. Round 3: Hearthvale lives

`docs/LORE.md` is canon from now on. Where LORE and older code or this document disagree,
LORE wins. **LORE §12** lists every line in the built game that it replaces, with the new
text; apply it exactly. LORE §9.10 (*Who knows what*) decides what each character may say:
a truth marked *hidden* is never spoken by anyone until the game reveals it.

The author's rule, again, because round 3 touches it everywhere: Lyra lives for herself.
She stops the player, runs or leaves **only when that is better for her, or when staying
is not worth it to her**. She is warm, nosy, teasing good company by default, and she never
threatens or hints that she might leave. Other villagers live their own lives too: they
talk to each other, like and dislike each other, gossip, and remember the player.

### 19.1 The eighteen villagers (characters: `src/entities/npc*.js`, `src/art/characters_*`)

- Ten new villagers join the eight, exactly as LORE §6 describes them: `hobb`, `wenna`,
  `hess`, `sabeth`, `alder`, `petra`, `tilly`, `tansy`, `corran`, `wys`. Their profiles
  go in a new file `src/entities/npc_data_more.js` (`export const MORE_PROFILES = [...]`
  and `export const MORE_KNOWS = { bram: { hobb: '…' }, … }` for what the original eight
  think of the newcomers). `npc_data.js` appends them in one place at the end of the file.
  Do not rewrite the original eight's entries (the canon agent edits a few of their facts).
- Every profile follows the NPC schema (§7) plus: `howAreYou: [...]` (their answer to
  "how are you?", from LORE §6), `saysOutLoud: [...]`, `family: { parent: [], child: [],
  spouse: [], sibling: [], ward: [] }` (ids), and facts may carry
  `hiddenFrom: ['lyra']` or `knownBy: [...]` (LORE §9.10). Facts the LORE marks hidden are
  `topic: 'secret'` with a high `minFamiliarity` and are never offered to Lyra.
- Homes and days follow LORE §10 *Homes*. Location ids (built by the world agent):
  `chandlery`, `lamplight_lane`, `ashby_house`, `dye_cottage`, `weavers_row`, `net_shed`,
  `wenna_hives`. Each villager sleeps in a bed whose `owner` is their id.
- Wys is faction `guard` and fights like Rowan. Hess hunts: she fights hostile creatures
  that come near (never villagers, never the player unless there is a crime).
- Hobb walks the lamp-round at dusk: he lights the village lamps one by one (lamp objects
  with `state.lit`, see 19.2). After he passes, a lamp stays lit until dawn.
- Wenna is nearly blind (milky eyes, walks with a stick, keeps a hand out); Petra is 84;
  both move slowly. Art must make every new villager recognisable at game scale
  (silhouette, hair, colours, a held item) and give each a portrait.

### 19.2 New places (world: `src/world/*`, `src/art/world_*`, `src/art/props_*`)

LORE §10: Lamplight Lane running east from the chapel behind the smithy, with the Ambrels'
chandlery at its end and the bench outside; Ashby House on the south side of the square
facing the well; the dye-vats cottage east of the Wayhouse by the stream above the bridge
(the stream runs violet and teal below it); Weavers' Row, a short lane south of the square
with Nan Pike's loom and two or three small houses; Corran's net-shed at the landward end of
the dock; Wenna's hives among the lindens at Whisperwood's near edge. Beds with owners for
all ten (Wys gets the second cot in the guardhouse, Tansy a bed in the farmhouse). Village
lamps along the square and the lanes as objects of type `lamp` with `state.lit` (lit lamps
give light at night; unlit ones do not). Spawns for the ten new villagers at their homes.
New props get art and `LOOKS` text. The village must still read clearly and path cleanly:
every door reachable, no villager stuck.

### 19.3 Village social life (social: `src/ai/social/*`, `src/ai/plugins/social_plugin.js`,
`src/ai/plugins/village_plugin.js`, and only the `social()`, `chatWith()` and `hears()`
methods of `npc.js`)

`game.village` (a `Village`, created by `village_plugin.install`) owns the social world:

- **Bonds.** A directed graph `village.bond(a, b) → { affinity -100..100, trust 0..100,
  familiarity 0..100, tags: ['parent'|'child'|'spouse'|'sibling'|'friend'|'rival'|'crush'|
  'mentor'|'apprentice'|'ward'|'grudge'…], note }`, seeded from LORE §6 (each profile's
  relationships and the relationship map) for all 18 villagers and Lyra (`lyra` is a node;
  her side also lives in `mind.relationships`, which stays the source of truth for her).
  Bonds drift with every conversation, favor, slight and rumor. Saved and loaded.
- **Conversations.** `village.converse(aId, bId, { topic })` makes a 2–6 line exchange
  from both speakers' voices, their bond, the time and weather, what they know, their
  shared history and the rumors they carry. Topics: small talk, work, family, the player,
  Lyra, Maren, the bandits, the ward, each other's secrets they know, LORE §5 *In the air
  this week*. Every line is in character (use each profile's voice and LORE §11), never a
  generic template that could come from anyone. On screen, the lines play as speech bubbles
  in turn; off screen, a conversation resolves instantly as a summary. Each conversation is
  logged: `village.log → [{ t, day, a, b, topic, summary, lines?, effects }]`.
- **The rhythm.** Villagers who share a place and are awake start conversations on their
  own (eating, socialising, working side by side, passing in the lane), a few per in-game
  hour across the village, more in the evening at the Kettle. Lyra takes part as herself:
  she visits people she loves (her parents most of all, LORE §7 *Lyra's people*), and her
  side of each conversation comes from her mind (mood, relationships, memories) and is
  remembered by her mind like any other conversation (`applyConversation`).
- **Gossip.** Notable events become rumors `{ id, about, text, valence -1..1, source,
  t, heardBy: [ids] }`: the player's deeds (autonomy `deed` and `crime` events, gifts,
  help, quests, fights), Lyra's choices (leaving the player, moving back to the Kettle),
  and village news. Rumors spread one listener at a time in conversations, are retold with
  small distortions, shift each hearer's `opinionOfPlayer` a little, come up when the
  player talks to someone ("Heard you pulled the wolf off Tansy."), and reach Lyra as
  hearsay knowledge (weighed less than what she saw herself).
- **Talking to anyone.** `village.playerSays(npc, text) → Promise<{ lines: [string],
  mood?, options? }>`: the player can say anything to any villager. Greetings and "how
  are you?" get that villager's own answer (`howAreYou`); questions about people, places
  and topics get what they know at their familiarity with the player; thanks, compliments,
  insults and threats change their opinion; Lyra overhears if she is near. With a Claude
  provider available (`game.brain.providers.current()`), the reply comes from Claude: the
  villager's profile, voice, opinion of the player, the facts they would share, the rumors
  they carry and the last few exchanges, returning JSON `{ say, opinion_delta, learned?:
  [fact ids], rumor? }`. Local fallback on any failure. Claude is called **only on a player
  action** (pressing send), never from a timer.
- **Listen in.** `village.canListen()` returns the conversation playing near the player,
  if any; `village.listenIn(conv) → Promise<lines>`: a player action, so with Claude
  available Claude writes the next exchange between those two (4–8 lines, in their voices,
  from their bond, their news and rumors); otherwise the local generator does.
- **While you slept.** On `player_sleep`/`player_wake`: `village.nightSummary(day) →
  Promise<[string]>` gives 3–6 short lines of the day's village life (who talked, what
  spread, who fell out, what Lyra did). Local first; with Claude available (sleeping is a
  player action) Claude may rewrite it as a few warm sentences. Never blocks the sleep.
- **Always-on mode.** Setting `villageAi: 'player' | 'always'` (default `'player'`).
  `'always'` works only with the API-key provider and lets Claude write on-screen ambient
  conversations near the player, at most one every 45 s. Never with claude.ai sampling.
- Events: `village_talk {a, b, topic, summary}`, `rumor {rumor}`,
  `bond_changed {a, b, bond}`.

### 19.4 Worth it (autonomy: `src/ai/mind/autonomy*`)

`autonomy.worth() → { stay, cost, net, reasons: [{ text, weight }] }`, recomputed each
update and shown in the Mind panel. **Stay** is what being with the player gives her: trust
and affection, the Maren thread (the stranger came from Maren's "other end" and is her best
clue), shared good days, promises kept, the hearthwatch wage, safety together in danger, the
player being good to people she loves. **Cost** is what it takes from her: harm done to her,
fear, lies, broken promises, being pushed after a no, harm to villagers, crimes, dangerous
asks, and time taken from her own life (her parents, the waystones). Small wrongs she can
afford are weighed and let go, and fade. State changes come from the weighing with
hysteresis: `wary` / `apart` / `left` only when the net value stays low; an intervention
(warn, step between, bind, flee) only when protecting herself or someone she loves is worth
more than the risk. LORE §7 *Boundaries* sets the hard lines (a second deliberate blow; a
knock-out of her or someone she loves means `gone`). She never threatens to leave.

### 19.5 Memory editing (mind: `src/ai/mind/*`, `memory_plugin.js`; the `memory_edits`
field in `src/ai/brain/prompt.js` and its application in `brain.js`)

Implement §17.4 end to end: `edit_memory`, `update_knowledge`, `retract_knowledge`, and
`forget` with history; `memory_edits` from Claude; sleep consolidation that merges, fades,
supersedes and reframes; the player's requests weighed like any other request.

### 19.6 UI (ui: `src/ui/*`, `src/styles.css`; render: `src/render/*`)

The villager dialog gains a "Say something…" field (with the mic when dictation exists)
calling `village.playerSays`; a "Listen in" prompt appears when a conversation plays near
the player; the morning card shows *While you slept*; the Mind panel's People tab covers all
eighteen and shows who she is close to and how the village feels about the player; "You &
her" shows the `worth()` breakdown; memories and knowledge show the *edited* mark and the
earlier version. All of this works on a phone. Nights get darker per §18.

### 19.7 Her village protects her (the author, after playtesting)

"I tried to kill her, but then she just left and disappeared from the village. No, it's her
village. She should be able to ask help for other people. They can come and help her."

- Hearthvale is Lyra's home. **She never leaves the map or vanishes** — not when hurt, not
  in `left`, not in `gone`. `gone` now means she has cut the player out of her life: she
  lives with her parents at the chandlery (or her room at the Kettle), keeps her distance,
  and the village stands with her. She can still be spoken to (r13, the author: "even if
  somebody really hates me, make me able to talk to them"): she hears it, and answers as she
  feels: a word at most offline, or silence when pressed (shown as an act, §23.3), her own
  choice with Claude. Out of earshot she hears nothing. (LORE §7's table changes to
  match: the road to Saltmere is something she *thinks about*, never a despawn.)
- **Calling for help.** When she is attacked, badly hurt, or afraid for her life, she shouts
  for help (a real line, by name when someone is near: "Rowan! Hess!") and runs toward
  people. The mind/behavior emit `call_for_help { victim, attacker, x, y, severity }`.
- **The village answers** (characters, in `npc.js`, on `call_for_help` and on any attack on
  a villager) — those who *hear* it (§29.4: walls muffle a cry): guards (Rowan, Wys) and Hess
  come running and fight the attacker they see (one they only heard of, they come to look
  for); Mira, her parents, Elda or Aveline come to tend her (heal, help her up, walk her
  home); others shout, shield children, fetch the watch, or flee. A villager who was downed
  can call for help too.
- **Consequences** (social + autonomy): the attack becomes a rumor that spreads fast, face to
  face (§29.2); opinions of the player fall as it reaches people (most among those who love her); shops
  may refuse the player; the watch may confront or bar the player from the Kettle for a
  time; amends are possible but slow. Her parents' and friends' opinions of the player
  matter to her own weighing.

### 19.8 Beds, and ground that feels real (the author, after playtesting)

- **Everyone sleeps in a bed in their own home.** Nobody sleeps on a floor: not in the
  chapel, the forge, the shop or the inn's common room. Every villager (all eighteen) and
  Lyra have a bed whose `owner` is their id, in their home (a back room, a loft, a cell, an
  upstairs room). If a bed is ever missing, they walk home and sit by the hearth instead of
  lying on the floor.
- **Sleeping looks right.** Anyone in a bed lies in it the way the bed is oriented (head on
  the pillow, blanket over the body), never sideways across it.
- **Finding your bed** (r13; the author: "I'm not able to find my bed"; `src/world/home.js`,
  `src/ui/home_pointer.js`, `src/ai/plugins/home_plugin.js`): the player's bed in the
  Wayhouse is named "Your bed" and wears a "Your bed" tag whenever the player is inside
  the cottage. **Menu → Home** marks the way: the tag over the bed when it is on screen,
  an arrow with "Home" at the screen's edge when it is not, until the player reaches it,
  sleeps, or turns it off there ("Home: marked"). Asking anyone where the bed is ("where
  is my bed", "where do I sleep", "I can't find my house"…, `asksForHome`) gets the way in
  words — the Wayhouse, which way and how far from the one asked, which bed — from Lyra
  (a plugin question; Claude gets the facts in its prompt and a `show_home` action) and
  from every villager (`player_talk.js` local reply; the Claude brief carries the same
  fact), and the game marks the way whoever words the answer, once they do answer: not after
  a silence they chose (§23.3), and not by a Lyra who has broken off with the player or cut
  them off (her word is the whole answer; Claude's `show_home` stays hers to use). Lyra says
  "our cottage" only while she sleeps in the Wayhouse too (`mind.agenda.sleepAt`), not while
  she lodges at the Kettle or the chandlery (LORE: Hearthwatch, and where she sleeps).
- **Sleep and sit** (r13; the author: "I can't sit anywhere, and I can't sleep";
  `src/world/rest.js`). Your bed says "Sleep until morning" at **any hour** (no more
  "from 6 PM"): you wake at 7 the next morning (the same morning before 7), healed, and the
  game saves, as before. Not while a fight is near (`sleepBlocked`: a hostile within 10
  tiles, a blow taken in the last 8 s, lying fallen, carrying someone, burning through the
  Last Stand's minute: §25): a toast says why. *Round 13 x 14a:* any bed that is nobody's
  (an empty house in Brindlecombe) sleeps you the same way and says the same words; "Your
  bed", Menu → Home and the map's home mark still mean the Wayhouse bed (`home.js`
  `homeBed`). The calendar turns before the sleep's save, so a birthday the night carried
  you into is had once and saved as had (§32.10).
  **Every chair, stool, bench and pew is a seat** (`Seat` in objects.js): the use button
  says "Sit"; you sit in the villagers' own sitting pose (a chair at a table faces it,
  the rest face out), sharing their seats (`obj._sitters`: a full bench says so). Moving
  stands you up and walks on; a swing, a roll or the use button ("Stand up") stands you up
  and is spent doing it; a blow knocks you out of the seat. A bench with words says them
  as you sit. Saved seated, you load standing where you sat down from.
- **Ground reads true.** Anything drawn as raised (a terrace, a rock band, a cliff face, a
  retaining wall, a steep bank) is solid along its face and climbable only by stairs, steps
  or a ramp drawn as such; anything walkable must look walkable. No walking up walls.

## 20. Story and cutscenes (`src/story/*`)

The author: "you put lore but without a cutscene. I have no idea what is the role lore. Make
me some lore." The lore must reach the player in the game, not only in a file.

- **Cutscene engine** (`src/story/cutscene.js`): letterboxed scenes that play scripts made of
  steps — illustrated full-screen panels (procedurally painted pixel art with parallax,
  light and particles: falling snow, brightfall, embers, fog), in-world camera moves over the
  real map, actors walking/turning/emoting, narration, dialogue with portraits and names,
  sound, music swells, and voiced lines (§21). Tap/click/Space advances; hold or a Skip
  button skips; it pauses the game; text is drawn at full resolution; it fits a phone in
  portrait and landscape.
- **A line never waits for its voice** (r8; the author: "the cutscene at the start does not
  work"). A tap first finishes the typing; the next moves on at once and stops the voice; a
  tap in a quiet pause (a title card, a held panel) cuts it short. Each line keeps its own
  clock: it moves on by itself at its reading time, and only a clip that really starts
  playing (`voice.play`'s `onStart`) may hold it until the clip ends (whichever is later).
  A clip that is slow, failed, or blocked (audio not yet allowed on an iPhone; a suspended
  context is never "played" silently) is dropped at the reading time (`maxLatency`,
  `wanted`), and after three failures in a row the scene carries on silently.
  `scripts/cutscene_check.mjs` taps the New Game prologue through on a phone (390×640 and
  844×340) with voices working, blocked and slow: about 14 s of fast taps.
- **Never a bare caption over black** (r13; the author: "in the end of the first cutscene, I
  have seen that [Lyra] talks, but there is no pictures"). Cause: a replay (Prologue on the
  title screen or in the menu) plays the `world` block as its stand-in panel and kept only
  the lines and sounds, so the block's own fade-in was skipped and the fade-out before it
  left Lyra's last lines on black. Now a replay keeps the block's fades too (the
  "Wayhouse, morning" panel is seen), and the player never speaks a line while a
  fade-out still covers the screen (`fadedOut`: the picture comes back under the line,
  not waited on, so the voice timing is unchanged). New Game plays the same lines on the
  live map, inside the Wayhouse, with her portrait beside each.
- **The prologue** (plays on New Game, skippable, replayable from the title screen and the
  menu): Halcyre and the broken Song, the Drift, the warded villages, Hearthvale and its
  Wellstone, Lyra's birth under the Brightfall to old Hobb and Wenna, Maren going into the
  Sunken Ruins, Lyra and Hess climbing the Hollowcrown, the melted circle in the snow and
  the stranger in it, the carry down, eighty-one days of sleep — and the player waking in the
  Wayhouse with Lyra there. It ends in play.
- **Story scenes in play**, triggered by places, people and trust: meeting Hobb and Wenna
  (Wenna wants to touch your face), Lyra telling the night of the lamps, the Weeping Cut
  (only at high trust, at the quarry), Maren's thread (Aveline's account, the ruins gate,
  the journal), and the chapel candles leaning toward the stranger. Each plays once,
  respects Lyra's state (she won't tell secrets to someone she doesn't trust), and is
  remembered by her mind.
- **The Book of Halcyre** (menu): the lore as an illustrated in-game book — the world, magic,
  dungeons, Hearthvale, its people, and the story so far — chapters unlocked as the player
  learns them (from story.js and what the player has heard), so the player always knows what
  the lore is and why it matters.

## 21. Voices (`src/audio/voice*.js`, `src/story/sfx.js`, `scripts/voice/*`)

The author (r9): "here is voices to use instead of the one you have … and only put voices
for cutscenes", with their own reference voices and how they make voices and sound for their
videos; earlier: "you do not have to record voices for AI talking with each other… text is
enough".

- **Only the cutscenes are spoken**: the prologue, the story scenes in play, the mission
  scenes and the boss intros (everything `src/story/*` plays). Villagers' barks, Lyra's
  lines in the world and her chat replies, and people talking to each other are text. There
  is no live voice (no Kokoro in the browser, no claude.ai reading, no browser speech).
  Settings → Sound & voices keeps *Spoken scenes* (on/off) and *Voice volume*.
- **The cast** (`scripts/voice/cast.json`, reasons and measurements in `CASTING.md`): the
  narrator is the author's Void; Lyra is the author's goth-girl voice (without the glass
  ring); the men are the author's Bro voice shaped for age and character (Hobb slower and
  lower with a waver, Varek lower and rough, Corran thin, rough and wavering); the other
  women are the goth-girl voice reshaped (pitch, vocal-tract size, pace) until they measure
  clearly apart from Lyra and from each other.
- **Made the author's way** (`scripts/voice/`): Chatterbox (free TTS) conditioned on the
  reference (reshaped per character), three seeds per line, each take transcribed with
  Whisper, the take with every word right kept (ties: the one most like the reference, with
  no long holes); cut on its real loudness (10 ms frames above -42 dB, gaps under 0.12 s
  ignored) from the first sound to the last with 10 ms fades; the Void's chain (3 semitones
  down, a quiet layer an octave lower, echoes at 90 and 160 ms, a small bass boost, -3.5 dB
  at 350 Hz and +2.5 dB at 2.8 kHz, the words evened out so a line's end never fades); a room
  or a muffle where a scene is indoors or remembered; -16 LUFS, true peak under -1.5 dBTP;
  mono MP3. The finished clip is transcribed again: if an effect hid a word, the effects are
  lightened and it is heard again; its word times go into the manifest. Clips are cached by
  speaker + text + settings, so only changed lines are spoken again.
- **Playback** (`src/audio/voice.js`): `voice.play({ speaker, text })` finds the clip by
  the line's words (a renamed Lyra or a changed line simply has none and types itself).
  **A line never waits for its voice** (§20). **Captions follow the voice**: each word pops
  in the moment it is spoken (the clip's word times on the audio clock); without a clip, the
  line types itself.
- **Scene sound, made in code** (`src/story/sfx.js`; the author: "every action gets its own
  sound"): steps `{ sfx }`, `{ bed }`, `{ heart }`, `{ hush: ms }`, `{ slam }`, and `cues` on a
  spoken line that fire on a word as it is spoken (or typed) — footsteps in snow, the litter
  creaking, the stone ring's hum, the candles leaning, gravelight, the Wellstone, landings,
  flashes, cracks; big moments stack a sub thump, a crash, a long ring and a braam. A quiet
  bed under every scene (wind, a room, the chapel, a drone, whispers, a cave, the village, the
  lake), a heartbeat where fear lives, and before the prologue's biggest moment ("It was
  you.") near silence with a thin ringing tone, then the sound slammed back in. Effects duck
  under every spoken word (a sidechain made from the word times) and the music dips under
  the voice, so the voice always wins.

## 22. Magic: the Weave (`src/magic/*`)

The author: "There is base magical ways of casting, like throwing or blasting or punching or
summoning… and then there's those things that add into the path: dark power, fire, water…
literally everything… You make a combination of all of them… If you add another thing to
the magic system, it just works with everything else flawlessly and very fast… Colors and
effects and powers… I start with a small blast or a projectile, and after that I kill a
boss and I get a fire element. I can put it into my magic… make magic skills… blast with
fire, and after that I get multiple hits… divisions… a whole magic system that makes me
able to combine magic and fight with it."

**In the story.** Nobody in Hearthvale can do what the stranger can: hold raw Drift in the
hands and shape it with Lanternwright glyphs, the lost craft the Song was made of. The
village calls it **weaving**. Lyra notices first (a story scene); she is a lumencrafter and
can name what she sees, but she cannot do it. What the player weaves is seen, talked about
and remembered (rumors, Lyra's mind). LORE gains §13 *The Weave* (written with the
missions, never revealing §9 hidden truths).

### 22.1 A weave = one Shape + Essences + Twists

Every spell the player makes is data: `{ id, name?, shape, essences: [..], twists: [..] }`.
It is compiled once into a **plan** (`compileWeave`) and cast through one generic runtime.
Nothing is written per combination: a new shape, essence, twist, status or reaction is one
registry entry, and it works with every other entry automatically.

- **Shapes** (how it leaves the hands; `SHAPES` in `src/magic/shapes.js`): `bolt`
  (projectile; the starting shape), `blast` (short cone burst), `strike` (a punch with an
  impact wave), `throw` (lobbed, lands and bursts), `beam` (held line), `nova` (ring around
  the caster), `orb` (slow, big, pulses on what it passes), `summon` (a familiar whose form
  and attacks come from the essences), `rune` (a glyph trap on the ground), `rain` (strikes
  falling on the aimed spot), `wall` (a barrier line), `dash` (a blink that leaves the
  weave in a trail). Each defines base numbers (`dmg, cost, cooldown, speed, range, radius,
  count, life`) and `emit(ctx)`, which creates **bodies**.
- **Essences** (what it is made of; `ESSENCES` in `src/magic/essences.js`): `fire`, `water`,
  `frost`, `storm`, `earth`, `wind`, `nature`, `poison`, `light`, `dark`, `iron`, `song`,
  plus `raw` (unaspected violet weave, used when a weave has no essence). Each has a
  palette `{ core, glow, spark, deep }`, a light `{ color, radius }`, a particle style
  (`flame`, `drop`, `shard`, `spark`, `pebble`, `gust`, `leaf`, `bubble`, `mote`, `wisp`,
  `filing`, `note`), a sound, a damage type, a status it applies (`burning`, `soaked`,
  `chilled`→`frozen`, `shocked`, `staggered`, `knocked`, `rooted`, `poisoned`, `dazzled`,
  `drained`, `sundered`, `charmed`…), terrain touches (fire scorches grass, frost glazes
  water, water leaves puddles…), and `tags`. A weave may hold up to 2 essences (3 later);
  bodies carry all of them: palettes blend, damage is split across types, every status
  lands at reduced potency.
- **Twists** (how it behaves; `TWISTS` in `src/magic/twists.js`) are hook objects:
  `multishot` (+2 bodies, fanned), `split` (on hit, divides into 3 smaller), `pierce`,
  `bounce` (ricochets), `chain` (jumps to a nearby foe), `homing`, `echo` (casts again a
  moment later), `big`, `swift`, `burst` (explodes on hit or at the end), `linger` (leaves
  a ground patch of its essences), `orbit` (circles the caster first), `volley` (three in
  quick succession), `spiral` (weaving path), `leech` (heals the caster a little),
  `charge` (every weave charges while held, §22.4; this twist charges twice as fast, to
  ×3 instead of ×2.5, and makes even a beam charge instead of pour). Hooks: `onPlan(plan)`, `onEmit(bodies)`, `onSpawn(body)`,
  `onUpdate(body, dt)`, `onHit(body, target)`, `onEnd(body)`, plus multipliers
  (`dmg, cost, cooldown, speed, size, life`). Children made by twists (split, burst,
  chain) inherit the weave minus that twist, with a generation cap, so nothing recurses
  forever.
- **Statuses and reactions** (`src/magic/status.js`): statuses carry tags; a short
  `REACTIONS` list keyed by tag pairs gives combos (wet + shock = arcing stun, wet + frost =
  freeze, fire + wind = spreading flames, fire + nature = wildfire, fire + wet = scalding
  steam that blinds, earth + water = mud that slows, light + dark = eclipse burst, poison
  + fire = toxic flare, iron + storm = conducted bolt…). An essence with no reaction
  still works. Statuses show on actors (flicker, tint, drips, sparks, frost rime, bubbles).
- **Numbers.** Cost = (shape cost + essence costs) × twist multipliers; cooldown and damage
  scale the same way; every plan stays inside a power budget so a combination is never
  free or useless. On top of the budget's cost every weave pays a surcharge in mana only
  (round 15, §40.10: `costSurcharge`: ×1.15, +25% for each essence past the first, +12% for
  each twist, a strong shape its own ×1.05–1.25), and the old 90-mana ceiling is gone (600).
  Names are generated ("Splitting Ember Bolt", "Echoing Tide Nova").
- **Cooldowns you can feel** (r12; the author: "the skills doesn't have cooldown"). Each
  shape's own cooldown is stretched by its scale (`COOLDOWN_SCALE` in
  `src/magic/balance.js`) before the clamp (0.16–12 s): Spark (bolt) 0.75 s, strike 1.5 s,
  blast 1.6 s, rune 1.75 s, throw 2 s, dash 2.1 s, orb 2.9 s, nova 3.5 s, rain 6.2 s,
  wall 6.6 s; a beam cools 1 s after it is let go; bind (4.5 s), ward (8 s) and summon
  (6 s) were already slow and stay. Twists and essences scale on top (swift shorter,
  volley and echo longer). The longer wait buys a little damage inside the budget (+10%
  per e-fold of the scale: a Spark +9%, a nova +12%), so a cooldown is never a pure nerf.
  A weave's timer follows the weave (its parts, `plan.key`), not its slot: the same weave
  in two slots waits once, moving it neither dodges nor hands on a timer. Only the
  player is paced by it (Lyra, familiars and bosses keep their own timers). Focus, charms
  and cast speed shorten it (`magic.cooldownOf`).
- **Hold to charge** (r12; the author: "if I hold it it gets stronger"). Every weave but a
  beam charges while it is held and is cast on the release. A press shorter than 0.18 s
  is a tap (k = 0, exactly as before); past it (round 14b follow-up, §38.6: from the press)
  you stand still, the stick only turning you, and the charge k
  grows to 1 at 1.5 s after the press (cast speed shortens it; the charge twist halves
  it). At charge k a weave hits ×(1 + 1.5k) (×2.5 full; the twist ×(1 + 2k), ×3), is up
  to ×1.45 bigger and flies up to ×1.25 faster; binds hold, wards shield and surges last
  longer by their own scalings; count and range stay. It costs ×(1 + 1.5k) mana (×2.5 full;
  the charge twist ×(1 + 2k), ×3: round 15, §40.10, as much more as it hits), paid at the
  release (`magic.chargedCost`); the charge stops growing at what the mana in hand can pay for (the
  button says so). A weave still cooling cannot start a charge. One charge at a time: a
  second weave pressed meanwhile lets the first one go. Beams pour while held as before.
- **Mana.** A violet bar under health (start 40, regenerates; grows with level and
  missions). **Four weave slots** on the hotbar to start (six later).
- **Rules of harm** (r8; the author: "the spells do not do any damage"). A weave physically
  hits whoever its strike touches except the caster — bolts, beams, blasts, cones and novas
  included; what lingers (patches, rains, runes, walls, trails, familiars), a bind's ring and
  a ward spare friends unless aimed at one. A friend it hits was **aimed at** (a deliberate
  blow, with all of §19.7's weight) when the aim named them, the aim point sat within 20 px
  of them with nobody nearer, or a straight weave's line passed within 12 px of them before
  anyone else (`magic.aimedFriend`, which the aim preview may ask); otherwise it is an
  **accident**: half damage, no status, no crime, no claim of self-defense, and Lyra and the
  village weigh it as one (a fight's worth of stray clips is one small wrong). A quick tap
  auto-aims only at foes, also when it is let go after its press (r12: every weave is cast
  on the release; the hold keeps the aim's `auto`). A weave let go after a hold names a
  friend only if the aim had named her for 0.3 s before the release, or since the press
  (`FRIEND_STEADY`): while a charge gathers she may walk into its line or under the cursor,
  and that is not aiming at her (if it hits her, it is an accident). Hits read: big outlined damage numbers (essence tints lifted until
  they read on any ground), a white blink, and a small health bar under whoever was hurt
  (`src/render/health_bars.js`: at the feet, since the numbers rise over the head; red under
  creatures and bosses, a quieter green under villagers and Lyra, never the player; it fades
  three seconds after the last hit). Numbers and bars are drawn over speech; a small screen
  draws only as many speech bubbles as it has room for (Lyra's, the player's, then the
  nearest), and bubbles keep off the player, Lyra and foes just hit (`src/render/bubbles.js`),
  so a fight in a shouting crowd still reads.

### 22.2 Runtime contract (`src/magic/magic.js`, `game.magic`)

- `game.magic.cast(caster, slotOrWeave, aim {x, y}) → { ok, reason?, plan }`;
  `game.magic.slots[0..5]`, `game.magic.mana {cur, max}`, `game.magic.unlocked {shapes,
  essences, twists}` (Sets), `unlock(kind, id, source)`, `setSlot(i, weave)`,
  `compile(weave) → plan`, `bodies` (live bodies: `{ kind: 'projectile'|'area'|'beam'|
  'strike'|'summon'|'rune'|'wall'|'trail', x, y, vx, vy, r, angle, age, life, owner,
  plan, essences, palette, gen }`), serialize/deserialize.
- Holds: `castStart(caster, slot, aim, { charge })` on the press (a beam pours at once;
  anything else waits, charging when `charge` is asked — the controls ask it for every
  press), `castHold(caster, aim)` each step (→ `{ mode, t, k, live, capped }`),
  `castRelease(caster, aim)` casts at charge k, `castCancel(caster)` lets go for free.
  Cooldowns: `cooldownLeft(i)`, `cooldownFraction(i)`, `cooldownTotal(i)`,
  `cooldownOfPlan(plan)`, `resetCooldowns()`.
- "Try all magic" (§24 Practice): `startTrial()` / `endTrial()`, `trial` (null when off),
  `realUnlocked` / `isEarned(kind, id)` (what is really earned, also during a trial),
  `trialDrafts` (weaves that left their slot when a trial ended).
- Bus events: `spell_cast {caster, weave, plan, slot, chargeK}`, `spell_hit {body, target,
  amount, essences}`, `status_applied {target, status}`, `reaction {id, x, y}`,
  `magic_unlocked {kind, id, source}`, `mana_changed {cur, max}`, `weave_ready {key,
  plan}` (a cooldown ran out), `magic_trial {on}`.
- Visuals live in `src/magic/fx.js` (a render layer drawing every body by kind with its
  palette, particle style and light, impacts, trails, status overlays, screen shake) and
  sound in `src/magic/sfx.js` (synthesized, per essence and shape). Core draws a plain
  fallback if fx is absent. Budget: 60 fps on a phone with a full screen of weaves (pooled
  bodies and particles, hard caps).
- **Test that it is combinatorial:** every shape × essence (and pairs) × twist (and
  triples) compiles, casts and runs for a few simulated seconds with no error, no NaN, no
  runaway body count, within a time budget.

### 22.3 Getting magic: missions and bosses (`src/missions/*`)

A mission system: givers (villagers, Lyra, the notice board), objectives (`defeat`
species/boss, `bring` items, `reach` a place at a time, `talk`, `weave` with a given
essence or shape, `protect`), progress tracking, a journal (Missions tab), map/HUD
markers, rewards (`magic` components, coins, items, xp), saved. Every shape (except the
starting `bolt`), essence and twist comes from exactly one mission or boss, in a curve
that gives the player something new every few minutes at first. Missions are written in
each giver's LORE voice, fit Hearthvale's life (the ward, the Drift, the bandits, the
ruins, the lake that hums), and never reveal hidden truths. Lyra has opinions: she may
come along, refuse what is too dangerous, worry about `dark`, and remembers what the player
did.

**Bosses** (each with art, a health bar, telegraphed attack patterns and phases, an arena,
a short intro scene, and a component reward): *Varek One-Eye* at the bandit camp (gives
`fire`: the fire that never goes out), *Greyjaw* the pack leader in deep Whisperwood,
*the Mother of Slimes* in the quarry's rain-pools, *the Lake's Hum* in Mirror Lake, and
*the Bone Warden* in the Sunken Ruins (gives `dark`). Rewards are picked up as glowing
glyph-shards with a short reveal ("You can weave fire").

**How hard** (round 15, §40.8; the author: "I don't think the 3 or 2 minutes fights are
enough … if I wanted to do it alone, like 4 minutes or like something that is really hard
… There is no time limit, but like make it have a really good damage and a really good
defense"; this replaces the one-to-three minutes of round 4). Each boss names the level it
is meant for (`defs.js` `level`: the Mother 4, Varek 5, Greyjaw 6, the Lake's Hum 7, the
Bone Warden 9). Alone at that level, a good build (two thirds of the points in Might or
Weave, the rest in Vitality or Focus, a few potions) needs about four minutes or more of a
genuinely hard fight; with a companion somewhat less; a much higher level less, never a
burst. No time limit and no enrage: the length is the boss's strength. **Damage**: its blows
are heavy (a few unread markers drop you). **Defense** (`boss.js`): armour (`def`, taken off
every blow down to the armour floor), resistances by damage type (`resist`), one blow takes
at most 3% of its health (`capBlow`, asked by `combat.damage`), and a hand that strikes it
for 4% inside about two seconds raises its **guard** for 3 s (a ring of its colour, "guarded"
over it): 12% of each blow gets through, pressing it holds it longer (to 6 s), and when it
falls the slate is clean, an opening. Each hand counts on its own (a companion adds hers).
Every attack is still telegraphed for at least half a second with a ground marker.

### 22.4 Controls (`src/core/input.js`, `src/ui/touch.js`, `src/ui/spellbook.js`)

- **Phone, held sideways (landscape) is the battle layout**: the left side is a floating
  move stick (appears under the thumb); the right side has the sword button, the dodge,
  and the weave buttons in an arc. Drag from a weave button to aim (a preview shows the
  line, cone, circle or landing spot for its shape), release to cast, drag back to cancel;
  a tap casts at the nearest foe; holding charges it. Safe areas (notches) respected; the
  HUD is a thin top strip. Portrait keeps working. A one-time hint suggests turning the
  phone.
- **Desktop**: move with WASD, aim with the mouse, sword on the left button, each weave on
  its number key 1–6 or a click on its hotbar slot (toward the mouse), B opens the
  Spellbook. The right button casts nothing (since Antigravity, §40.15, at the author's
  "spells should work only with number keys"); round 16 took away its small-mouse mark and
  rewrote the help texts (§41.4). **Choosing a weave is the gamepad's alone**: RT casts the
  chosen weave, LT / RB move the choice (its name shows over the bar for a moment). On mouse
  and keys nothing casts a choice, so the wheel, Q and R choose nothing (the wheel still
  moves a lock-on); a mark that no button cast only misled.
- **A click on a hotbar slot casts it** (r13; the author: "I click the button and the
  skill gets unselected after I hit it"): it is that slot's number key (`Weaving.
  clickStart` / `clickEnd`, source `click`): the press starts it, the release casts it, a
  quick click casts at once, a hold charges (and may be dragged out over the world to aim
  at the mouse); with the mouse still on the slot it aims the way a key does with the
  mouse away: the nearest foe in range, else straight ahead. It selects nothing, leaves no
  focus (a later Space swings the sword) and raises no slot; the name over the bar names
  the slot under the mouse or the one being cast. A keyboard Enter on a focused slot is a
  quick click; an empty slot opens the Spellbook on it; a right click on a slot opens it
  too.
- **Press, hold, release, on every device** (r12): a weave starts on the press and is
  cast on the release (`src/ui/weaving.js` `begin`/`finish`); a quick tap of a key, a
  click or a touch casts within the 0.18 s tap window (about 0.1 s later than an instant
  cast), a hold charges. The button shows it: a ring filling round the weave button (and
  the desktop hotbar slot), pulsing when full, dimmed with a hollow mana drop when the
  mana in hand caps it; in the world, motes gather at the hands with a light and a
  rising tone (none inside the tap window), and the release throws a burst that grows
  with the charge (a full one: a star, a wider ring, a small kick); the hit spark grows
  and a full charge's damage number is bigger. A weave cooling shows a dark sweep with
  a bright leading edge and its whole seconds while one or more is left, flashes when
  it comes back (a soft tick for waits over 1.2 s); pressing it then shakes it (the
  seconds flash red) with a quiet "not ready" knock (at most every 0.6 s, so pressing
  again and again does not drum), and nothing is cast. The magic
  lesson teaches the hold (a real charged cast moves it on) and the cooldown.
- **The Spellbook**: craft and edit weaves (pick a shape, essences, twists from what is
  unlocked; see cost, cooldown and damage; a live preview casts it at a training dummy),
  **the preview is the real Weave** (r13; the author: "when I [add] twists on spells, it
  does not change the preview"; `src/ui/weave_sandbox.js`): a sandbox with its own bus,
  clock, entity manager, combat, `Magic` runtime and fx layer, in a small walled arena with
  two straw dummies, casts the very plan the Spellbook compiled every 2.6 s (3.4 s for
  the slow shapes), the way a press and release would (a beam pours 1.2 s, a charge
  gathers 0.75 s), so every twist does what it does in the world — multishot fans,
  split bursts, bounce rebounds, chain arcs to the second dummy, orbit circles, spiral
  weaves, echo recasts, volley bursts, big and swift change the body, linger leaves its
  patch, burst explodes, homing turns after the dummy as it steps aside, pierce passes
  through, leech threads life back (green numbers), charge gathers first; a ward is shown
  stopping two stones the dummy throws. It is silent, never touches the real world,
  runs only while the Spellbook is open; if it cannot be built, the old imitation
  (`spellbook_preview.js`) plays instead. On a phone held upright the preview stays
  pinned at the top of the book while the steps scroll under it (sideways it already
  stayed on the left), so a twist tapped far down is seen changing the weave,
  assign them to slots, name them. Works on a phone in both orientations. Its Cast tile
  says how a weave is cast ("Tap or hold", "Hold" for a beam, "Fast charge" with the
  charge twist). While "Try all magic" runs, its header says "Trying all magic"; weaves
  made then that left their slot when it ended wait in a "From trying all magic" row (a
  tap weaves one into the open slot when it can be woven).

### 22.5 Bind and Ward (the author: "even the binding spell that the girl has, I can have it as well, or a shield spell that would save me from spells")

Two more shapes, plain registry entries like the rest:
- `bind` — the player's own Stillring: a ring of light that closes on the aimed target and
  holds it (rooted, unable to attack or cast) for a short time; essences flavor it (fire
  ring burns, frost freezes the hold longer, storm shocks, dark drains, song lulls, nature
  roots with vines…); bosses resist it (shorter hold, diminishing returns). Lyra teaches it
  at high trust as "the polite way to say stop" (a mission); binding a villager or Lyra is
  an attack with all of §19.7's weight.
- `ward` — a shield around the caster (or an ally it is aimed at) that absorbs a set amount
  of damage and blocks enemy projectiles and spells for a few seconds; essences flavor it
  (light reflects bolts back, fire burns whoever strikes it, frost chills them, earth and
  iron absorb more but slow you, water heals a little, wind deflects missiles, storm
  shocks, dark drinks a little health, nature grows thorns, poison stings, song shields
  nearby friends too); twists apply where they make sense (big = wider, linger = lasts
  longer, orbit = a ring of small shields, burst = explodes when it breaks). It is earned
  through a mission (fit it to the watch or the chapel).

*As built (r7/weave2).* Both are entries in `SHAPES` with their flavor tables
(`BIND_FLAVORS`, `WARD_FLAVORS`). Shapes may now carry hooks and `onPlan` like twists, and
`adapt: { twistId: { hooks: false, onPlan, clause } }` for a twist that means something
else on them (compile.js, naming.js). Two body kinds join the list: `bind` (the ring
holding its `target`) and `ward` (a shield on its `target`, with `shield`/`shieldMax`).
A bind's missile is a homing ring; whatever a bind weave touches is held through
`magic.holdTarget(body, target)` (status `bound`: root + disable; bosses BOSS_HOLD of
the time, halved per bind in a row, shrugged off after three, forgotten after 14 s;
children hold 55%; a lingering patch only roots). `combat.damage` asks
`magic.absorb(target, amount, source, opts)` before a blow lands (a blow taken whole still
emits `damage` with `amount: 0, absorbed`). Wards stop foes' `Projectile`s, foes' weave
missiles and boss `glob`/`bubble` hazards; bosses held by `disabled` pause their moves.
Bus: `bind {source, target, seconds, plan, resisted}`, `ward {caster, bearer, shield,
plan}`, `ward_broken {bearer, caster, plan}`. Missions: Lyra's *The Polite Way to Say
Stop* (trust 72; its lesson waits while she is unsure: a talk step's `trust`) and Wys's
*Two Is a Patrol* (the King's Road, the afternoon, wolves).

## 23. Talk to anyone, the way you talk to Lyra (the author: "I want to be able to talk to all the NPCs, and talk to them like I talk with this girl")

- The chat panel addresses whoever the player chooses: Lyra by default, or any villager
  near the player (a "To:" chip row with the portraits of who is within earshot; tapping a
  villager in the world or their portrait selects them; the field reads "Say something to
  Hobb…"). The same typing, mic and history as with Lyra; each villager keeps their own
  conversation history (saved), and the panel shows it when they are selected.
- Replies come from `village.playerSays` (§19.3): Claude with that villager's mind — profile,
  voice, opinion of the player, what they know and would share, rumors, their own memories
  of the player — on the player's action, with the local fallback. Villagers remember what
  the player said, talk about it to others, and it shapes their opinion; Lyra overhears
  when near. The villager dialog's own "Say something…" field stays as a shortcut.
- **Never a locked chat** (r13, the author: "even if somebody really hates me, make me able
  to talk to them. Because in real life, if somebody hates me, I can still talk to them").
  Hate, fear, terror, grief and "cut ties" never disable the field or say someone "won't
  talk to you": the words always reach them and are remembered, and they answer as they
  feel (cold, insulting, terrified, begging, refusing to help, one word, or turning away).
  The only reasons not to be heard are physical: dead, unconscious or downed, out of
  earshot, or a cutscene. "Has gone on her way" ends that conversation: an answer still on
  its way is never given, and catching up with her starts a new one.
- **Talking to whoever is in front of you** (round 14b, decision D3 and D4; the author:
  "Sometimes I click on them and try to talk to them. Stop this"): a tap or click on a
  person never opens talk (a click is the sword wherever it lands; the coach says once per
  life, at the first blow on a calm person, how talking works now). T, Enter, pad Y, the
  Talk buttons and the phone's idle Talk call `ui.talkToNearest()`: the nearest person in
  front of the player, facing first (`chat_target.nearestTalkTarget`: the companion, Lyra
  and every villager; asleep counts, downed and another roof do not), else the nearest in
  earshot, else **Everyone nearby** (say it aloud, §33.5). Beside someone, the phone's round
  button reads "Talk to Bram" and opens the chat to Bram (`ui.talkTo(id)`); Help and Search
  stay what they are for the downed and the dead. E on a person still opens their dialog
  (shop, gifts, missions); in the chat, a villager within reach has a "Trade · Give · Work"
  button (44 px) for it, farther off the header says "walk up to Bram to trade". The chat's
  default target is the nearest, else the companion (`party.holder`), else everyone
  nearby; Lyra, when she is not with you, is a person like anyone else: her chip shows
  while she can hear the chat (her own earshot: 30 / 18 / 16 tiles apart, left, gone).

### 23.1 One memory of everything they say (`src/ai/said_today.js`, `game.saidToday`; the author: "Connect it and let it have like a shot of what it said in this day, even if it was pop up text")

Every line a character says goes into a per-character log for the day (Lyra and each
villager; 60 lines; deduplicated when the same line arrives by two routes): the `speech`
event (chat replies, barks, shouts, her will's lines), bubbles shown without it (overheard
talk, a cry), thoughts said aloud, a villager's conversations out of the player's earshot
(`village.finishExchange`), gossip and listen-in lines, and toasts that quote someone.
`note`, `today`, `repeats` (already said today, or near enough: a shared three-word run,
or the same question), `fresh`, `dropRepeats`, `promptLines`. Saved with the brain.

- **Claude** is told, in both prompts, what they already said today (the questions always,
  then the latest lines): "keep to it, build on it, never say the same thing or ask the same
  question twice". A Claude reply that repeats anyway loses that sentence.
- **Local replies** dodge it: Lyra's speech banks and her will's lines pick another line;
  villagers drop a repeated sentence and its short answer ("Have you eaten? You haven't."),
  and a shrug ("I couldn't say. Ask Petra.") is never given twice while another is unsaid.
- **Asked about it** ("what were you just saying?", "what did you say to Pip?"), a villager
  quotes the last thing they said today, over their head or in the chat (to that person, if
  one is named), from this log (`player_talk.js` `recallSaid`); Lyra's Claude prompt has it.
- **"Did Elda tell you anything?"** Lyra answers from the message she really got
  (`ask.did_tell`, §23.2): who brought it and what it said, "not yet" while the promise is
  open, a plain no when nobody came.

### 23.2 Promises become real actions (`src/ai/social/commitments.js`, `village.commitments`; the author: "she said okay, but she didn't actually go", "The AI said he would give me something but didn't")

When the player asks a villager for something they can do, the game understands the ask
(`detect`), checks it is possible and whether they are willing (`decide`: can, will, why),
and their answer carries what they decided. A yes is a **commitment** the game carries out:

- **tell** ("go and talk to Lyra for me", "tell her I'm sorry"): when they are free they walk
  to her (village_life's `keep` step), the two talk (lines in the world, a listen-in), and
  Lyra really hears it (`Autonomy.hearMessage`: remembered with who brought it; an apology
  weighed as if said to her face; a call to come goes on her open agenda §16.12). Due within
  1.5 days.
- **give** ("can I have a honey cake"): the item changes hands now, from their own trade
  (`GIVES`: Elda's cakes, bread and stew, Mira's herbs, Corran's fish…, each with the opinion
  it needs; at most two gifts a day, never the same twice). An offer in their own words
  ("take a honey cake for the road") is handed over too.
- **teach** ("teach me magic"): a part they actually know — their errands that end in a
  weave (`TEACHES`, from `missions/data.js`; LORE §13): the lesson (the mission) starts and
  the part unlocks when it is done. Not yet: they say when ("after First Spark"); none to
  teach: they say who does. Lyra's own "teach me" offers her lesson (`offer_lesson`).

A no says plainly why. Claude, when it voices them, is told the ask and what is possible,
and answers with `commit: { kind, agree }`; the game never acts on a yes it has not checked
(a yes to the impossible is answered with the plain reason). A promise not kept by its day
is **broken**: both sides remember (their notes, the player's toast), and they own it first
next time. Kept: "Elda kept their word — Elda found Lyra and talked to her for you". A
villager who has gone on their way, or backed off in fear, cannot answer after: a late
reply is not delivered, and the field says so. Saved in `village.commitments`.
Sleeping to morning (§19.8, now at any hour) breaks no promise: hours skipped are hours
nobody could keep one in, so an open promise's day moves on with the clock (the walk a sleep
interrupted starts again). "Teach me" asks for a lesson on its own; "show me…" only with the
weave in it, so "show me where my bed is" is the way home (§19.8), never a lesson.
*Round 13 x 14a:* a "go tell Lyra" while she is out past the vale (the wider world, §32)
waits for her to come home: the villager says so ("She's out past the vale just now. I'll
tell her when she's back"), never walks out into the wilds after her, turns back from a
walk begun if she leaves (`commitments.lyraAway`, `stopWalk`), and a day lost to her
absence breaks it with that reason ("Lyra was away, out past the vale").

### 23.3 Silence is a choice made after hearing (`src/ai/silence.js`; the author: "make them able to choose to not respond to me but they have to get my msg so they get it and decide to not answer")

Within earshot, every line the player sends reaches the person first (out of earshot,
nothing does: Lyra's `player_message`, her will's weighing of an apology and her record of
the talk wait until she can hear): into their conversation (a
villager's talk and chat history, Lyra's `mind.conversation`), into what they remember of
the player, and into their Claude prompt or local rules. Then they decide whether to answer.
Silence is one answer, and the player sees it done, as a narration row in the chat and
their back turned (`silenceAct`, `turnAway`): "Elda hears you. She says nothing and turns
away." Never an empty screen, a disabled field, "didn't catch that" or a failure.

- **Offline** (local rules): someone cold to the player (hostile, or raw with what the
  player did) who has just answered them coldly lets the next line pressed on them within
  a minute go unanswered, then speaks again; a terrified witness falls silent after terror,
  begging and a scream (§29.3); Lyra, cut off or broken off, gives a word to the first line
  and silence to the next one pressed on her within 40 s, and her "…" is a silence too.
- **With Claude**: villagers answer `{"silent": true, "say": ""}` (the schema carries it;
  the rules say they always hear and may say nothing); Lyra, gone or left, may give an empty
  say with no action. The game keeps a silence only where it sees a reason (cold, wronged,
  threatened, insulted, wary or worse; for Lyra, gone or left): a friend's silence for no
  reason falls back to their own words. The next prompt carries it: "You: (you heard it, and
  said nothing)".
- A silent turn makes no promise and gives nothing (a request met with silence is a no).

## 24. One clean menu (the author: "the settings [are] so multiplied… when I press the menu I see all the things that I see in the HUD")

- The pause menu never repeats what the HUD already gives one tap away. One menu: Resume,
  Spellbook, Missions, Lyra (her Mind panel), Home (r13: marks the way to your bed, §19.8),
  The Book of Halcyre, Settings, Save, Quit to title.
- **Notices is a bell in the corner, never in the menu** (round 16; the author chose "a bell
  button with a label in the corner, removed from the Menu. H works the same way."). The
  HUD's corner holds the bell (its own pixel bell and the word "Notices" under it, on every
  screen; never the mission line's scroll), Talk on a computer, and Menu; the phone HUD's
  allow-list admits the bell (phone_check), and the menu never lists Notices (menu_check).
  On a computer H opens or closes it, except while you are down: then H (and E) call for
  help exactly as in Version 12, the key goes on untouched to the fall's own screen, the
  bell steps aside, and Notices open when you fall closes. It does not pause the world (a
  glance, like the chat): its list grows and its times stay fresh while it is open (§41.4). Settings are grouped into a few tabs (Game, Controls, Sound & voices, Minds
  (Claude), Display), each option exactly once, with short plain explanations; nothing
  duplicated between the settings, the menu and the HUD.
- **Game → Practice** (r12; the author: "can you add in the settings a thing that will
  reset states and a thing that gives me all the magic stuff to try it"): three action rows
  (a label, a note and a button; not settings, so never saved with them), each behind the
  in-game confirm (`ui.confirm`, danger), both greyed on the title screen and while the
  player lies fallen, the note saying why.
  - **Reset stat points**: every spent point back to spend again, free
    (`Progression.resetPoints()`; greyed with nothing spent). "All N points come back to
    spend again. Your level, gear and weaves stay." A toast then says to open the
    Character sheet; its points badge shows them. While Free stat points is on it takes
    the free points off (the real ones still wait).
  - **Free stat points: On/Off** (r13; the author: "give me a button to give me inf stats
    points like the magic thing"; "infinite stats should work like magic"): a switch like
    Try all magic (`Progression.startFree()` / `endFree()`, `progression.free`). On: the
    points really spent are kept aside (`realPoints`) and every attribute can be raised as
    far as you like (up to 999 each; the stat pipeline's caps still hold), free, on the
    Character sheet, which then shows −, + and +10 on each row and a "Free points" badge
    instead of a count (the HUD card's points badge hides). Off: exactly the points
    really spent come back; levels gained meanwhile leave their points to spend. The
    chapel's respec waits until it is off. Saved with the game (`free`, `realPoints`;
    free points are not clamped to the levels on load, the real ones are); greyed on the
    title screen and while fallen like the other rows.
  - **Try all magic: On/Off**: every shape, essence, twist and price, six weave slots,
    three essences and four twists to a weave, until it is turned off here
    (`Magic.startTrial()` / `endTrial()`). The mana is not refilled. The real unlocks,
    sources, slot counts and weaves are kept aside; a real reward earned meanwhile (a
    mission's part, a slot, a boss's price) goes into the real state too, so it stays
    when the trial ends (boss price drops, glyph shards, mission reveals and offers ask
    the real sets: `magic.realUnlocked`). Off: the real unlocks and counts come back, a
    weave made meanwhile that the real parts can weave stays in its slot, any other goes
    back to what was there and waits in the Spellbook as a draft; prices still running
    that were only borrowed end, their modifiers with them. The confirm warns that prices
    still cost what they say (Berserk's end can still end the story). Saved with the game
    (the save holds the real state and the trial's own slots; loading it keeps the trial
    on). Lent parts raise no "found" toast, Lyra line, lesson, book dot or Spellbook "new"
    mark; a weave made of them counts for no mission objective and spends none of Lyra's
    first-sight lines (`earnedPart` / `weaveEarned` in `src/missions/tracker.js`).

## 25. Prices: power with a cost (the author: "side effects, where I can choose… for 15 seconds my attack power +20%, but my HP goes down 40% for 2 minutes… or Berserk: strength 200%, speed, but I die at the end")

A fourth family in the Weave (`PRICES` in `src/magic/prices.js`), plain registry entries
that work with any weave: attach a price to a weave in the Spellbook (or weave a `surge`,
a self-cast shape whose essences choose what it empowers) and every cast pays it. Each price
is a **gain** and a **cost**, both timed modifiers on the shared stat pipeline (§26):
- `bloodprice` — +20% damage for 15 s; max HP −40% for 2 min.
- `berserk` — the last measure: 200% strength, +40% speed, faster swings and casts, no
  stagger, for 2 min; when it ends the heart gives out and the player falls (§27, with a
  short 30 s window).
- `glass` — +50% weave power for 30 s; take +50% damage for 30 s.
- `overdraw` — weaves cost no mana for 10 s; then no mana regeneration for 20 s. Casting
  it again while the well is dry borrows nothing (the drought is paid in full).
- `emberblood` — while active, lose 2% HP per second; cast 30% faster and weaves cost 30%
  less mana (the blood pays part of each) (toggle).
- `lastlight` — when the player would fall, heal fully once; max HP −50% until the next
  sleep.
- `oath` — +30% sword, weave power, armor and crit chance, +10% speed and cast speed, while
  the companion is near; if they are hurt, the player is too. (Its words name each share:
  "+30% to everything" was not true of speed.)
- `laststand` — the Last Stand (round 14: "if I die, maybe I come back for 1 minute and
  kill anybody, but it will not let me live anymore"). Carried by the Bone Warden (a
  second glyph-shard beside overdraw's, `BOSS_SECOND_PRICES`), never at the start, never
  lent by "Try all magic". Casting a weave that carries it asks first, in the game's own
  dialog with the danger style and "Not this" focused, the price in full ("you die for
  good… no kept flame, nobody can carry you to Mira, waking at home does not save you:
  your story ends and this save closes"); only a yes holds it (a ☠ mark on the HUD; a tap
  puts it out while it is only held). When you would die it rises you instead: whole, for
  60 s, strength ×2.5, weaves ×2, +35% speed, faster swings and casts, no stagger, damage
  taken ×0.4, and nothing can put you down (preventFall holds you at 1). While down with
  it held you may also choose to rise at once: a Rise button under the countdown that
  must be held for a second (R on a keyboard). The minute shows as embers off the body,
  the rage aura, fire at the screen's edges breathing faster as it runs out and white-hot
  in the last ten seconds, and the HUD timer. When it ends you die for good
  (`survival.burnOut`): the final death whatever flame burns or Settings say, its own
  curtain ("The fire goes out.") and memorial words, and Lyra's last entry says what she
  saw. Order with the others: lastlight catches the fall first (the last stand stays
  held); berserk's end cannot fell you while you burn, and the burn ends it. Saved as
  held or as the seconds left, so closing the page does not escape the minute.
Played and balanced in round 14b (`scripts/price_sim.mjs`: each price in a long fight at
level 1, beside no price at all; the author's own numbers kept as said). In a fight of
fifteen seconds every price but lastlight and oath (which pay off elsewhere) gives 20–50%
more damage; past thirty seconds bloodprice, glass and emberblood leave you lower, and
overdraw's drought takes back most of its burst. The table is the script's output.
Prices are earned like other components (missions, bosses, a few found), shown with their
cost in red in the Spellbook and on the hotbar button, and their timers on the HUD. Lyra
notices and has opinions (berserk frightens her).

## 26. Stats, levels and gear (the author: "I'm really interested to improve my gear and improve my health. And make stat points.")

- **One stat pipeline** (`src/core/stats.js`): every actor's derived stats = base + level +
  stat points + gear + timed modifiers (statuses, prices, food, potions). Combat, magic,
  movement and the HUD read derived stats only.
- **Levels and points**: xp from fights, missions, bosses and good deeds; each level gives
  3 points to spend: Vitality (max HP, regen), Might (sword and strike damage), Weave
  (spell power), Focus (max mana, mana regen, cooldowns), Grace (speed, dodge, crit),
  Resolve (status resistance, longer bleed-out window, carry speed). A character sheet in
  the menu; respec at the chapel for a price, or for free from Settings → Game → Reset
  stat points (§24; the Character sheet names both, the chapel only while Sister Aveline
  lives: round 14b made her killable, `character_view.respecWords`). Either gives back every spent point
  and keeps the level, gear, weaves and the points missions gave; health and mana settle
  into the new maximums.
- **How points add up** (round 14b, two passes). First the author: "when I put a lot of
  points of speed, I can like literally be so fast that it's unplayable … the difference
  between 180 and 200 is not as big of a difference as 50 and 70". A first pass bent every
  effect toward a ceiling; the author, after reading its numbers: "40% should always give
  40%, no matter what … you are really destroying the stats … if I put 5 points into
  something, it's a little benefit, but if I put 10, it's really a benefit … keep it only
  for the speed. And also like for the speeds of attacks. But for damage and like mana and
  health … not as harsh as this." So points are kept as counts by attribute id, and each
  effect follows one of three curves (`src/progression/attributes.js` `EFFECT_KIND`,
  `effectOf`, `pointsEffect`, `nextPoint`):

  | Kind | Effects | Curve | Shape |
  |---|---|---|---|
  | **speed** | walking pace (Grace), cooldowns (Focus), carrying pace (Resolve) | `x / √(1 + (x/cap)²)`, `x = per·n` | first points whole, then a hard bend: 50→70 is 17–31 times 180→200; 999 points within a hair of `cap` |
  | **gentle** | health, regen, sword, strike weaves, weave power, mana, mana regen, bleed-out | `per·K/a·((1 + n/K)^a − 1)`, `a` 0.65, `K` 50 | no ceiling; a point at n is worth `(1 + n/K)^(a−1)` of the first: 40 points give 90% of forty first points, 50→70 is 1.32 times 180→200, the 999th point still 34% |
  | **chance** | dodge, crit, status resistance | the speed curve, `cap` = the pipeline's clamp less everyone's base | 40%, 60% (10% base + 50%), 75%: points alone creep up on the clamp itself, never past |

  No attack or cast speed comes from a point except Focus's cooldowns (swing and cast speed
  are gear and prices only). The first point gives `per` (within 0.5%):

  | Attribute | Per point (07b2e76 → now) | 10 points (old line / first pass / now) | 50 points | 200 points |
  |---|---|---|---|---|
  | Vitality | health 6 → **10**, regen 0.12 → **0.2**/s | +60 / +59 / **+97** health | +300 / +230 / **+438** | +1200 / +345 / **+1420** |
  | Might | sword 0.8 → **1.2**, strike 5% → **7%** | +8 / +7.9 / **+11.6** sword | +40 / +30.7 / **+52.5** | +160 / +46 / **+170** |
  | Weave | weave power 5% → **8%** | +50% / +49% / **+77%** | +250% / +192% / **+350%** | +1000% / +287% / **+1136%** |
  | Focus | mana 5 → **8**, mana regen 6% → **8%**, cooldowns −2% (speed) | +50 / +49 / **+77** mana; cooldowns −20% / −19% / −19% | +250 / +177 / **+350**; ×0.4 clamp / −45% / −45% | +1000 / +243 / **+1136**; −50% at most |
  | Grace | speed 1.5% (speed), dodge 1.2% → **1.5%**, crit 1% → **1.5%** | speed +15% / +14.7% / +14.7%; dodge 12% / 11% / **14%** | speed +75% / +51% / +51%; dodge 40% clamp / 27% / **35%** | speed the 260 clamp / +68% / +68%; dodge 40% clamp / 30% / **39.6%** |
  | Resolve | resist 3% → **5%**, bleed-out 4 → **5** s, carrying 4% (speed) | resist 30% / 26% / **42%**; bleed-out +40 / +38 / **+48** s | resist 75% clamp / 47% / **72%**; bleed-out +200 / +103 / **+219** s | resist 75% clamp / 50% / **74.8%**; bleed-out to its 300 s clamp |

  Chosen by play (`scripts/stats_sim.mjs` plays the game's own pipeline, combat, Weave and
  the bosses' brains headless, for the old line, the first pass and now): five points in
  Might, Weave or Vitality at levels 1, 5 and 12 give a quarter more sword or Spark (or 30%
  more health) and bring one of a slime, a wolf, a bandit and a skeleton down a hit sooner
  (Varek needs three more blows to drop you); ten give half as much again (60% health), two
  hits fewer across the four (a wolf in one cut at level 12) and six more of Varek's blows;
  five and ten in Focus are at least 6 and 13 more Sparks from a full pool (level 12: 18 →
  28 → 37). A level-15 stranger with
  30 points in Might (the rest in Vitality) beats Varek, Greyjaw, the Lake's Hum and the
  Bone Warden in 12, 6, 26 and 16 s (median of three bot fights; with 30 in Weave and the
  rest in Focus, 10, 13, 13 and 13 s), against 33, 20, 33, 19 s with none in Might; by
  hand on a computer Varek yields in 12–40 s across runs. Nine bot fights a cell (the Lake's
  Hum is mostly its dives, so three are noisy): 12, 7, 18, 16 s with the sword (the old
  line 13, 7, 24, 16) and 10, 14, 11, 12 s with the Weave (old 12, 19, 13, 18). Fought by hand
  on the computer at level 15 (verifier, one run each, new against the old line): Varek
  with 30 Might 26 s against 43; Greyjaw at night with 30 Weave 18 s against 35; the Bone
  Warden with 30 Weave 21 s against 24 (its phases set most of that fight's length); the
  Lake's Hum with 30 Might 9 s against 24 (five cuts of ~88 between its dives). Far out, 50 Vitality at level 15 is 584
  health, more than Varek's 520 (the first pass never passed 506), and 100 Might or Weave
  bring him down in 4 cuts or 7 Sparks. Death stays dangerous: bosses and foes are
  unchanged, foes still bite harder as you level (THREAT), and with a third of the points
  in Vitality a boss's plain blow drops you in 32 or fewer at level 15 (the old line: 26).
  Mana and weave power have no wall (`STATS.maxMana` 9999 and `MANA_CAP` in
  `src/magic/balance.js` alike, weave power and strike ×50); the bleed-out window keeps its
  300 s clamp (about 51 Resolve). Tests: `tests/stat_curve.test.mjs`. An old save loads its
  counts and simply follows the curves; Reset stat points, Free stat points on and off and
  the chapel's respec are unchanged.
  The Character sheet says under each attribute what the next point adds, its main effect
  (every effect in the tooltip), as the number on the sheet will really move: read from the
  pipeline with one point more (`progression.nextGain`, the way the gear compare reads a
  piece), so gear, hastes and the clamps all count. Speed reads as a share of the normal
  pace, the same pace Berserk's +40% and every other speed percentage is a share of, so a
  point reads the same with Berserk running as without (0 Grace: "Next: +1.5% speed"; 49
  Grace: "+0.5% speed"); the Speed number's tooltip says so ("Each % is a share of your
  normal pace, 76."; every number with a percentage on it says what its % are a share of,
  and a chance's own +% reads "+30% of it", a share of the chance, never more points of it),
  and any number a clamp holds says "At its limit" there (a dodge build in dodge gear meets
  the 40% clamp). Health, mana and the sword, shown whole, read
  the exact step of the sheet's number before it is rounded (`exact`: the curve's step
  through every percentage and multiplier running: "+10 health", at 80 Might "+0.9 sword";
  with Berserk's ×2 "+1.7 sword", with Lastlight's −50% health "+5 health", as weave power
  already counted the Last Stand's +100%); a number at its clamp says so
  ("bleed-out at its limit"), and Free stat points at 999 says "As high as it goes". A small
  meter shows how much of the first point's worth the next still carries (speed at 80 Grace
  13%, dimmed past a third; Might at 80, 71%), and one line: "Speed and cooldowns slow down
  as they climb; strength, magic, health and mana keep growing."
- **Percentages are whole** (round 14b, `src/core/stats.js`): `value = clamp((base + Σadd)
  × (1 + Σpct) × Πmul)`, so a percentage is that share of the normal pace and adds the same
  whatever else runs: Berserk's "+40% speed" is +30.4 px/s (40% of 76) at 0, 50 and 999
  Grace, alone or with everything else (the first pass's soft knee, which let it add only
  18 px/s at 999 Grace, is gone). Slows (survival's weaknesses, statuses, ground, carrying,
  a cast) multiply in full. Speed's 260 is a safety clamp no real stack reaches: everything
  at once (999 Grace, Roadrunner Boots and the Murrel Cloak, a Swiftfoot Draught, a wind
  surge, Berserk, the Last Stand and Oath) is 225.7 px/s by plain sums, and only while
  Berserk and the Last Stand run together. Played by stick and keys on all three screens
  (`scripts/stats_check.mjs`, a phone at 4× CPU): the lanes, in at a door, a stream head on
  (stopped at the bank) and on a slant (sliding along it), rolls into a wall; never inside
  a wall, a shut door or water, at most 3.8 px a game step (`moveActor` splits moves into
  4 px anyway); Lyra at most 12 tiles behind and back beside you when you stop. At that pace
  a body needs ~23 px to stop, so a door wants lining up; the pace is the author's choice.
- **Gear**: slots weapon, armor, cloak, boots, two charms. Items have stats and a rarity
  color; Bram forges and upgrades weapons and armor (with ore, crystals and coin), Sabeth
  sews cloaks, Garrick sells charms, bosses and missions drop special pieces, Mira and Elda
  sell potions and food that give timed buffs. Equipping shows on the player's sprite where
  it reasonably can (weapon, cloak color, armor tint).

## 27. Death is dangerous (the author: "if I die, I would not be able to come back… except if I have some certain place to get me back… I lay down on the ground, so Lyra and other people can pick me up and help me… get me to a hospital… and I can do the same… just before I die… so cinematic")

- **Falling.** At 0 HP the player falls and lies on the ground, alive, with a **bleed-out
  timer** (75 s; Resolve lengthens it; berserk's end gives 30 s). The scene turns
  cinematic: a beat of slow motion, the color drains, a heartbeat, muffled sound, a
  closing vignette. The player can crawl a little and **call for help** (a button; the
  shout reaches whoever is in earshot).
- **The countdown** (round 14: "there isn't a clear countdown to me dying";
  `src/ui/death_view.js`, numbers from `survival.countdown()`). Under the body, one row:
  a ring that drains clockwise with the seconds left, the number big in its middle (red in
  the last quarter), and beside it what is happening. The ring kicks on every heartbeat,
  and the heart (`HEART_BPM`) goes from a resting 66 to a racing 158 as the window
  closes, then falters in the last 12% (weaker, uneven, some beats missing); the sound's
  lub-dub closes up as it races. Why it drains faster or slower is said (crawling, cold
  water, someone pressing on the wound, held on someone's shoulders). Whoever is saving
  you fills an inner gold ring and a bar: dressing the wound, lending warmth, lifting you,
  and the carry with its time to the cot (red if it is longer than the seconds you have).
  Phone sideways the ring is 88 px, upright 96 px, a computer 136 px; it stays clear of the
  stick, the hotbar and the buttons.
- **Crawling** (round 14: "the crawling has no animation"). A fallen body drags itself
  face down: a four-frame crawl in every direction (`paintCrawl` in
  `art/characters_humanoid.js`: one arm reaching past the head, the other hauling, the
  opposite knee driving; laid along the ground for left and right, flattened for up and
  down), painted only for whoever falls (`ensureCrawl`, off the boot path). The frame is
  picked by distance dragged (2.5 px a frame), so hands never slide. 11 px/s (walking is
  60), 88 px in all, and it drains the window 1.6× while you move. A pool of blood where
  someone falls and a smear behind them (`survival/trail.js`, cosmetic, capped, not saved,
  fading over 2.5 min; water takes it). Villagers and Lyra on the ground drag themselves
  away from whoever stands over them (0.8× the player's pace).
- **Rescue.** Lyra comes for the player whatever their quarrel (LORE: she never leaves a
  living person to die when she could carry them; how she speaks to them while doing it
  depends on everything between them), and so do villagers in earshot (the watch, Hess,
  Mira, Hobb…). A rescuer can **revive on the spot** if they have the means (Mira's salves,
  Lyra's lending warmth — partial health and a *bruised* weakness) or **pick the player up
  and carry them** to a place of healing — **Mira's herbalist (the village's sickroom)** or
  **the chapel** — before the timer runs out. Carrying is shown (the rescuer carries the
  player; the camera follows in letterbox; Lyra talks to them on the way). Reaching a
  sickroom bed in time: the player wakes there hours later, tended, with Mira's bill and a
  weakness for a while.
- **The player can do the same.** Villagers and Lyra who fall (they never die) lie with
  their own window; the player can revive them (potion, a healing weave) or pick them up
  and carry them to the sickroom (slow walk, no attacking, can drop them), then go back to
  the fight. Saving someone is remembered: big trust and affection, rumors, Lyra's diary.
  If nobody comes in time they are carried off gravely hurt and out for a day.
- **Death.** If the window closes, the player dies. **A kept flame brings them back**: at
  the chapel, Sister Aveline can relight the stranger's family flame for them (a rite, a
  price; one at a time). Dying with a kept flame: they wake at the chapel at dawn, the flame
  spent, *flame-thin* (weaker) for a day, and the village knows. Dying without
  one ends the story: a memorial (Lyra's last diary entry about them, what the village
  says), and that save can never be continued — it moves to *Past lives* on the title
  screen. New Game explains this clearly. A setting (Game tab) can soften it to "wake at
  home" for players who want that; it is off by default, as the author wants.
- **The ember-ring: death costs everything you carry** (round 14: "I lose all my coins,
  and the place I died in would have this Elden Ring thing… click E to regain my coins…
  if I die before going there, I lose it"). Coming back from a death (the kept flame, or
  waking at home) leaves every coin where you fell (`survival.dropRing`,
  `survival/ember_ring.js`): a ring of embers on the ground with the coins in its heart,
  sparks rising, lit at night. Walk back and take it (E, or the hand button: "Take back
  your 57 coins"). Die again before you reach it and it goes out, coins and all (the
  waking words say so); die with an empty purse and there is no new ring. One at a time,
  saved with the game (`survival.serialize().ring`, a few dozen bytes). A tag floats over
  it while it is in view and an ember arrow at the screen's edge points the way with the
  paces to it (`ui/ember_ring_view.js`, clear of the HUD, the hotbar and the thumbs: it
  measures the mission line and the corner cards as drawn, so Interface size's zoom on a
  computer never puts it on them, round 13 x 14a); maps
  read `survival.mapMarks()`. Lyra knows (her prompt). A rescue is not a death: carried
  to the sickroom you keep your purse (less Mira's bill). The final death leaves no ring.
  Only coins: items stay with you. (The watch's fine when it hauls you in stays 10%.)
- **Checked** by `tests/death_heavier.test.mjs` (the crawl frames, the drag, the
  countdown's numbers and the heart, the ember-ring's life, the Last Stand's rules) and
  `scripts/death_check.mjs`, which plays all of it by touch on a phone both ways and by
  keys on a computer (countdown in view and clear of the stick and hotbar, crawl, the
  rescue bar, the ring and its arrow, taking it back, the confirm, the held Rise, the end).

## 28. Errands, problems, and the missing (the author: "everyone has a job… he needs to go to the ironsmith today… he doesn't find the ironsmith… he is not able to continue his day… Claude thinks: why am I not able to continue my job? The shopkeeper isn't there. Where is he? He will ask other villagers… if they don't know, they will search… ask more people… and at the end they might just say that he's missing, and they will have no idea why")

- **Errands.** Every villager's day has real errands that depend on other people and
  places, generated each morning from their work and relationships (data per villager in
  `src/ai/village_life/errands_data.js`): Hobb buys wick from Garrick and lights the lamps;
  Pip takes Bram his lunch; Elda buys honey from Wenna and eggs from Tansy; Tilly fetches
  ore from the quarry; Mira takes Petra her salve; Wys reports to Rowan at dusk; Alder
  brings Moot business to Elda; Corran sells his catch at the Kettle; Sabeth delivers cloth
  to Garrick… An errand = `{ who, purpose, needs: { person?, place?, item? }, window,
  then }`. Errands are visible (a villager walking somewhere has a reason the player can
  learn by asking or watching) and they make the village economy and relationships real.
- **Sightings.** Every villager (and Lyra) remembers who they saw, where and when
  (`lastSeen`), from their own eyes as they move about. This is what they actually know.
- **Problems.** When an errand cannot be done (the person is not where they should be,
  the shop is shut, the item is gone, the way is blocked), the villager has a **problem**
  and **thinks** about it: why can't I go on? who do I need? where would they be? who
  would know? Then they act: go where the person should be, check their home, ask the
  people most likely to know (family, work-mates, neighbors), ask again, wait, give up for
  today, or raise the alarm with the watch. Each villager asked answers from *their own*
  knowledge (sightings, the missing person's habits, rumors) and may reason and act in turn
  (they join the search, or remember something). Word spreads person to person; the watch
  organizes a search; Lyra hears and may ask the player ("Have you seen Garrick?") — and
  the player may lie. Found: "There you are!" and the day goes on. Not found by nightfall:
  **missing** becomes village knowledge; schedules adapt (someone minds the shop), people
  worry, and in the end they may say he's missing and have no idea why.
- **Claude thinks for them.** Each think step is a compact decision: the villager's profile
  and voice, what they know (sightings, habits, rumors, what others told them), the problem,
  and the actions open to them → `{ thought, say, action: { type: go|ask|wait|search|alarm|
  give_up|tell_lyra, target }, belief? }`. With a Claude provider (claude.ai or an API key)
  and the setting **"Villagers think with Claude: always"**, these steps run in the
  background, **batched** (one call reasons for every villager who has a pending problem),
  **budgeted** (at most one call per ~30 s, a per-session cap, quick tier), only when there
  is a real problem, and never for idle chatter; the local reasoner (the same actions from
  rules over the same knowledge) runs whenever Claude is off, busy, failing or over budget.
  Never block the game.
- **The player can follow it**: a villager with a problem shows it (a "?" over their head,
  their thought in the Mind-style Village view, what they say aloud); asking them "what's
  wrong?" gets their real situation.

## 29. Killing, witnesses and what the village can know (the author: "if I killed someone without nobody seeing it, nobody should know… they would feel that he's missing")

- A fallen villager can be **killed** only by the player's deliberate finishing blow (an
  explicit hold-to-strike on someone lying down, with a clear warning the first time). Since
  round 14b any adult can die by it, Lyra and whoever walks with you included; never a child
  (`isMinor`; §35.1). The bosses' rules are unchanged. The dead lie where they fell.
- **Witnesses** are anyone who saw it (line of sight, light, distance — night and walls
  hide things). Seen: murder — the alarm, the watch, Lyra's horror (§19.7 at its gravest),
  the village turns on the player. Unseen: nobody knows. The dead person's errands fail;
  §28 runs: people notice, ask, search, and say he is missing.
- **Bodies and evidence.** A body can be found (someone's search reaches it; a patrol; the
  lake gives it back after a few days). The player can carry a body (§27 carrying) and hide
  it (deep woods, the lake, the ruins). A found body turns *missing* into *murder*: the watch
  investigates with what people actually know — who was last seen with him, where, when
  (sightings of the player nearby), what the player said when asked — and may question the
  player, who can lie, deflect or confess. Suspicion is a belief, not a certainty; Lyra
  weighs it with everything else she knows of the player.
- Grief is real and lasting: family and friends mourn (their days change, their lines
  change), the village talks, the Moot meets, the dead person's work goes undone or
  passes to someone else.

### 29.1 How it is built (`src/murder/*`, `game.murder`; UI `src/ui/murder_view.js`)

- **Knowing** (`witness.js`): `look(game, seer, x, y)` → `{ clarity: 'clear'|'glimpse' }` or
  null: awake and up, the same space (both outdoors or the same building), within range
  (150 px by day falling to 56 px in the dark, 118 px under a lit lamp or fire, 210 px in a
  room, 40 px for Wenna), and a line of sight (walls block it; two trees in the way block
  it). Clear = close, or near in good light: they know who. `combat.damage` asks
  `murder.screenCrime()` before recording a crime: a blow nobody saw is no crime yet; the
  victim knows and tells the first person who reaches them, or the watch once up. Lyra's
  perception and autonomy, and the village's gossip, only take what was seen.
- **The finishing blow**: the attack button over a downed villager starts a held strike
  (`FINISH_HOLD` 1.5 s, a ring closing over them); the first time, a plain warning
  (`flags.finisherWarned`; Lyra has her own, round 14b). Never a child (by age, `isMinor`:
  §35.1). `murder.kill(v)` →
  `villageLife.markGone(id, { cause: 'killed', keepBody: true })`; the body lies still.
- **Seen**: the cries, the witnesses' terror (§29.3) and the rumor `murder`, carried face to
  face (§29.2). When the news reaches the watch (`raiseAlarm`): wanted (`player.crime =
  { level: 3, kind: 'murder' }`), the bell, `crime {kind: 'murder'}`, the village turns,
  shops refuse, Lyra goes (`murdered_villager` deed → `gone`). **Unseen**: nothing; §28 runs.
- **Bodies**: lift (`survival.startCarry`), and lay down / sink in the lake (back on the
  shore in 2–4 days, found in the morning) / hide in the deep woods (a search of the wood
  or Hess may find it) / leave in the ruins (kept). Seen carrying it: clearly → murder;
  a glimpse → a clue. Found → covered, laid out on a bier in the chapel, a funeral next
  dusk (a scene if the player is there), buried behind the chapel (a grave you can read).
- **The watch** (`investigation.js`): evidence from real knowledge (witnesses, carrying,
  over the body, last seen with, near the place and time, lies to anyone that sightings
  contradict, harm done before, the answers given) → suspicion (noisy-OR; ×0.8 out past
  the ward with nothing strong: "it could have been the bandits"). The lead (Rowan, else
  Wys, Hess, Alder) comes to ask: truth, lie, dodge or confess per question; ≥ 0.6 →
  "Go quietly / Run". The Moot (Alder, else Elda, Petra…) tries the stranger: guilty
  → *outside* for 3 days, the kept flame put out and barred, half the coin to the family;
  or not proven. Round 14b (§36.5): the stranger speaks a defence in their own words and
  each juror weighs it on their own knowledge (one Claude call each); the verdict emerges
  from the votes, and mercy is a lighter sentence (one day outside). The old arithmetic
  (a confession, a clear eyewitness, or suspicion ≥ 0.75) remains for the absent. Wanted and
  never caught: the Moot judges in their absence.
- **Grief and the world**: mourning (family 30 days, close friends 14, friends 4; family
  stay home of a morning, pray at dusk), grief in their first words, the Moot meets, the
  work passes (`HEIRS`, village_life `COVER`; the shop goes with it) or stays undone,
  missions pass to a stand-in or the notice board (`STAND_INS`; a word for the dead is
  skipped), the Maren thread goes through Petra, Mira or Elda if Aveline is gone, Lyra
  goes home to her surviving parent. Events: `villager_killed`, `murder_witnessed`,
  `body_hidden`, `body_found`, `murder_case`, `questioned`, `arrested`, `moot_met`,
  `funeral`, `moot_verdict`. Saved in `save.murder`.

### 29.2 Eyes and words (`src/ai/sight.js` over `murder/witness.js`; `village.js`; the author: "Villagers are able to see me kill behind walls… he shouldn't be able to send off the information until he meets other people")

- **One rule for eyes.** Every eye goes through `look()` (§29.1: awake, the same space, range
  for the light, a line of sight through no wall or house): Lyra's sight (`missions/lyra.js`
  was distance-only), the harmless kill she "saw from another house" and her cruelty
  reactions (perception), the villagers' sightings sweep and `npc.canSee` (was: the same
  building only), murder witnesses, and who saw a deed in the village's gossip.
  The line of sight stops at the tiles a blow stops at (§31.1 `wallTile`: walls, rock, a shut
  door); a felled tree's stump (§31.3) hides nobody; and a lamp under a roof lights its own
  room, never the street outside the wall (the rule the roofs give the renderer, §31.5), so
  the chapel's altar does not light a killing in the square.
- **News travels by meeting.** Grave news passes face to face only (`MEET` 88 px, the same
  roof, both awake). A killing seen is known by those who saw it and those near enough to
  make out the scream's words (96 px, and no wall between: §29.4); nobody else. The watch learns only when someone who knows
  reaches them (`tickNews` → `raiseAlarm`): then wanted, the bell, the body found, the case
  certain, the village turns, Lyra hears the bell. A watchman who saw it raises it at once;
  a witness who has run to one of the watch tells them within 64 px, roof or no roof (she
  shouts it in at the door).
- **Until then, nobody knows who did it.** A witness's account counts in the watch's case
  only once the watch has heard it; a body found first by someone else is a mystery at a
  mystery's pace (weighed again, and hastened, when the witness arrives). A witness does not
  "find" the body she saw fall. Shops refuse the killer only once they know (`knowsKiller`:
  saw it, were told, or heard the bell); `knownDead` likewise.

### 29.3 Witnesses are people (`murder.terrify`, `village.fearNote`, `village.afraidReply`, `ui/chat.js`; the author: "I killed in front of this old woman 3 people and she responds like this after, no effect")

- Someone who watched the stranger kill is **terrified** (`e.terror`, 18 h): they run for the
  watch, screaming (`npc.startFlee(…, { to })`: the nearest of Rowan, Wys or Hess awake, else
  the guardhouse; another cry for help on the way does not turn them aside), their opinion
  falls to the floor, and they **answer only in terror**: tapping them or picking them in
  the chat shows what the player sees ("Elda backs away from you, white to the lips.") each
  time the chat opens to them or turns to them (never twice in a row), the header says
  "terrified of you" (then "afraid of you", `chat_target.fearWord`), and
  the field stays open; what the player says reaches them and is remembered, and the answer
  is fear in their own words, never calm, never Claude wording it kindly, and no errands
  run for a killer. Pressed on and on (within a minute of each other), fear changes as a
  person's would: terror ("Don't come near me. Murderer."), then begging ("Please, love—
  please. I'm an old woman. Let me be."), then a scream for help ("Rowan! ROWAN! Somebody
  help me!"), then silence, shown as an act ("Elda hears you. She says nothing; she only
  backs away, shaking."; §23.3), and round again. Every line is kept in their talk, and
  they remember that the player came talking at them after what they saw.
- After two killings seen, they are never calm with the stranger again (`e.dread`, saved).
- Nor do they go back to the stranger's feet: a terrified (or dreading) witness never takes a
  helper's part beside them (`helpRole` gives `flee`: no tending, shielding or fetching by the
  body), and when their flight ends they do not return to the victim they had come to tend
  (`npc.endFlee`). Replayed: Elda, a tender by trade, knelt again by the next body at the
  killer's feet after a second cry.
- A villager who **has gone on their way** cannot answer after: a reply that comes late is
  not delivered (the author saw Elda answer after "Elda has gone on her way", twice).

### 29.4 Ears (`src/ai/hearing.js`; the author, of Wenna crying "Who's there? Stop it, whoever you are!" in the street at a killing inside the Ember Kettle: "How does it sees the death from the wall?")

Hearing is a sense like sight, with one rule, and it tells **what and where, never who**.

- **One rule for ears**: `hears(game, listener, x, y, loud, { mul })` → `'clear' | 'muffled' |
  null`. The reach is the loudness in open air (`LOUD`: words 44 px, a scream's words 96, a
  blow 300, a cry for help by severity 300 / 440 / 600; kin hear their own ×1.8 at severity 2+).
  A wall or a shut door on the straight line (`walls.js wallBetween`, the tiles that stop a
  blow) muffles it to `MUFFLE` 0.3 of the reach, and each further wall again: a scream inside
  a shut house is heard just outside it (180 px), not down the street. An open door lets it
  out: in line with the doorway it is open air; round the corner, along the way through the
  doorway, `DOOR` 0.6 of the reach, muffled. Asleep: 0.3 of the reach (the loudest, 0.6). The
  dead, the downed, the absent and the carried hear nothing.
- **Everyone uses it**: the village answering a cry (`npc.onCallForHelp`), the watch and Hess
  hearing a blow (`npc.onCrime`; a theft makes no sound, the bell is news, not a noise),
  `murder.heardBy` (the "nobody near enough to hear" toast; through a wall, "may have heard
  something"), the words of a witness's scream (`seenMurder`, 96 px, clear only), a fallen
  victim telling who did it (`TELL_REACH` 44 px, clear only), the village's own record of a cry
  (`village` `call_for_help`: who did it goes to those who see it and to whoever the hurt one
  can tell, never to all within 240 px), Lyra overhearing the player (110 px, clear only),
  the bystanders of the player's words in the village's news (a threat, an insult, a kind
  word: 90 px, clear only; Lyra saying she is leaving: 200 px, clear only; `witnessesNear(…,
  { words: true })`) — while a rescue or a helping hand is news only to those who saw it,
  and the player's own shout when fallen (`survival.alert`; the watch hunting a wanted stranger
  and the sight sweep keep their own reach). Lyra's cry at a crime (`barks` `crime_warning`)
  and what her perception makes of it take only a blow she saw (`sight.sawTheBlow`): out in
  the street beyond a wall she no longer shouts "What have you done?!" at a blow she never saw.
- **Hearing tells what and where.** A beast's snarl or a bandit's yell says what it is (the
  watch runs to fight the wolf it heard); a person — the player, Lyra, a villager — is known
  only by eyes (the sight rule: seen at the hurt one's side within 96 px, or the blow itself
  seen) or by words (the hurt one, close by; someone who ran to tell them: `onCallForHelp(p,
  true)` carries who the teller knew, and `culprit` for the one who really did it). Someone who
  only heard: stops, turns to the sound and says what they heard (`HEAR_LINES`: "What was
  that? It came from the Kettle!"; Wenna, who is blind, keeps "Who's there? Stop it, whoever
  you are!"), and may come to look (`look`: carers, the watch and Hess, those near), tend, or
  fetch the watch. They do not flee from the player, call them by name, shout the wanted
  lines, think less of them, or fight them. On the way (`helpStep`) they may see who stands
  over the hurt one, or be told by them: then they know (`learnWho`: the crime's rumor, as a
  witness), and answer as one who knows. A body come upon is found (`murder.bodySeen`: and
  the one standing over it is seen there).
- **Knowing the stranger is wanted is each villager's own** (`npc.knowsWanted`): the bell (a
  killing told to the watch, the Moot's sentence) reaches everyone; a blow reaches those who saw
  it, came and saw, were told by the hurt one, or had it face to face (the village's crime
  rumors today). Villagers flee a wanted stranger, a watchman strikes them on sight, and a shop
  turns them away, only when they know. `player.crime` stays the record combat keeps.
- **No crime on the wind.** A crime no longer makes the whole village colder the same day.
  Those who saw it are cold and think less of the stranger; those who only heard it are
  uneasy (`npc.uneasy`: a line about the place, never a person); everyone else learns it by
  meeting someone who knows (§29.2's news; `village.onHeard` moves them then).
- **Told is not seen.** A blow nobody saw is the hurt one's to tell (`murder.reveal`): when
  they tell whoever reaches them, the crime goes on record and its event carries a screen of
  its own (`lastScreen` with only the one told; `sawBlow`, `toldNow`). So `npc.onCrime` and
  the village's crime rumor take only the one told as knowing it, and a told crime makes no
  sound: the watchman in the square who happens to see the stranger walking by at that moment
  saw no blow, and neither fights, flees nor turns cold for it. The crime notice says what is
  true: "…and word of it is out. Once it reaches the watch, they will hunt you…".
- **A body found reaches Lyra as news.** She learns of a body found by someone else from the
  finder's own cry when she makes out the words (`murder.lyraHearsFinding`: `hears(…,
  LOUD.shout)` clear: in the open or in line with an open door), else when someone who knows
  tells her (the village's `found_dead` rumor reaches her face to face, `tickNews`), else with
  the whole village within the hour (`rec.lyraNewsAt` = `newsAt`). Never through two walls
  the moment someone next door finds it; she weighs the watch's case only once she knows.
- **Her mind's ears too.** What Lyra takes in of words said near her (`perception.onSpeech`,
  160 px) is only what she hears clearly (`hearsWords`): a name screamed in the next house is
  a noise.

## 30. pixelfx effects (the author: "download and use pixelfx if you see fit"; "the spells do not do any damage, and it's not clear")

**Third-party.** pixelfx (patch-gg, MIT, commit 5294518) is vendored in `src/vendor/pixelfx/` with its
LICENSE and NOTICE (Sprite Fusion by Hugo Duprez and Hollow Crown, both MIT). Only `core/*.js` and the
effects the game plays are copied; not its gallery (its font is not MIT), docs, tools or records. See
`THIRD_PARTY.md`.

**The view.** pixelfx is drawn for a side view; Hearthlight is seen from above. Nothing uses the stock
actor or acts. The effects we use were redrawn top-down where they needed it (each file says what changed
at its top): rings, pools and shockwaves lie on the floor as 0.6–0.75 ellipses; sparks, chips, clods and
drops scatter over the floor in x and y, hopping up the screen and landing near where they rose (a
per-particle floor in `core/sim.js`); aimed effects take the blow's angle (`aim`) and were looked at in
four to eight directions; statuses, heals and souls wrap the afflicted body's own sprite frame
(`pixel_fx_bodies.js`; a boss's from its own sheet, `bossFrame`). Effects that wrap a body are made round
ours from the start; pixelfx would otherwise fill in its 24x38 stand-in, and a body it cannot read keeps
the old look.

**The host** (`src/render/pixel_fx.js`, `game.pixelFx`): `play(id, { x, y | follow, dx, dy, angle,
palette, tag, life, ...opts })` → handle, `stop(handle | tag)`, `playing()`, `clear()`.
- Each live effect owns a pooled frame (color + light) sized to its bounds; when painted, the box its
  color fills is kept as a small picture and drawn into the world buffer at its world spot minus (ox, oy);
  its light is a second small picture added with `'lighter'` after the night's lighting (held back a
  little by day), so effects glow at night and never wash the day out.
- Layers: `ground` (under everyone), `body` (y-sorted round its anchor: a back half behind the body, a
  front half over it) and `top` (over actors and spells). Followers track their body and end with it.
- Culling: one-shots far off screen are not started; nothing off the view is drawn. A cap on effects at
  once (24 desktop, 12 phone; halved with reduced motion) drops the oldest least important first
  (ambience 0 < flourishes 1 < statuses 2 < hits 3). Hit sparks have a budget of their own (8, 4 on
  phones; crits 6, punches 4): a new one replaces the oldest whose flash is over, so a brawl's sparks
  never push statuses off the bodies.
- Each effect is painted at its own frame rate (pixelfx's 30 fps): between its frames its picture
  and its light are reused, moved with its body, so a 60 fps game paints each effect half as often. Past
  1.6 ms of painting in one rendered frame, effects show their last picture a frame (loops up to three)
  before repainting, so a screen full of effects costs about what a quiet fight does.
- Time: stepped with the world's `wdt`, so effects freeze while paused, in a hit-stop or a cutscene, and
  slow with `timeScale`.
- Reduced motion: ambience is skipped; every effect plays its `calm` mode, 15% smaller, with half the glow
  and no white pixels (drawn in its ramp's brightest color instead).

**Where it plays** (`src/render/pixel_fx_play.js`, the catalog in `pixel_fx_catalog.js`):
- Every blow: the hit spark at the target's chest, thrown along the blow, in the weave's palette for a
  weave (replaces combat's streaks and the weave's debris spray, a pinch of the essence's own stuff stays);
  a critical hit gets the starburst (replaces the old star). The Strike's fist: a real punch (a white-hot
  blob, ink wedges, a ring of dust, clods over the floor), the fist's only spark.
- Statuses on the body (the old tint and overlay step aside while it plays): burning, chilled, poisoned,
  drained (cursed), stunned/staggered, dazzled (dazed); the fallen bleed; berserk's rage on the player.
  The game's own ice crust stays for "frozen".
- Bind: hands come up out of a pool round the bound one and hold on (replaces the spray). A blow on a
  ward: a spark glancing off the shell (the dome is the ward's own).
- Heals: Lyra's spell (green), potions (red), the sickroom; revival with help (gold; combat plays it, its
  old shimmer steps aside; getting up alone stays without fanfare); the kept flame lit (a gold burst).
- Foe deaths: a cartoon poof that hides the fading body (replaces the old puff). Bosses arrive in a puff;
  beaten for good, the soul lifts out of them.
- Pickups, a chest's haul, level-ups (combat plays it; the old gold spray steps aside), stat points
  spent: a burst of light with hoops at a slant and twinkles over the ground, sized to the moment.
- Ambience: a few butterflies over the meadows by day, bats at dusk (`pixel_fx_critters.js`, tiny,
  seen from above with a shadow); fireflies and leaves stay `weather.js`'s. None indoors, in rain or under
  reduced motion.

Tests: `tests/pixel_fx.test.mjs`. Shots: `scripts/pixelfx_shots.mjs` (in the game, three screen sizes,
day and night), `scripts/pixelfx_preview.mjs` (contact sheets from above, aimed several ways).

## 31. Combat in a world with walls (round 13, the author: "Why am I able to hit through walls?"; "The spells do not have a stun"; "Skill magic like strike isn't able to destroy a tree"; "the dummies, I'm unable to hit them with the sword … no damage is shown … they do not gain XP"; "the church, the lights inside of it shows from the roof")

### 31.1 Walls stop blows (`src/world/walls.js`)
One rule for every attack, the tiles projectiles already stopped at: `map.blocksProjectile`
(walls, rock, palisades, ruin walls, the edge) and closed doors.
- `wallTile(game, tx, ty)`, `wallAt(game, x, y)`, `wallBetween(game, x0, y0, x1, y1)` (a grid
  walk of every tile the segment crosses; the two end tiles do not count, so a body hugging a
  wall stays in reach) and `canReach(game, a, b)` (feet lifted 3 px, where actors collide).
- The sword and every creature's bite (`combat.melee`) skip anyone `canReach` says no to,
  and so does the finishing blow on someone fallen (§29.1 `murder.finishTarget`).
- So does the use button (`core/interact.js` `candidates`): a bed, a chest or a shopkeeper
  on the far side of a house wall is out of reach from the street (replayed: "Garrick's bed"
  was offered through the general store's east wall). Doors, windows and signs on a wall
  stand on its tile, an end tile, so they are used as before.
- Weaves (`bodies.js` `reaches(rt, x, y, a)`, `magic.blocked(...)`): rings, bursts, cones, the
  strike's fist (thrown into a wall it lands on the wall's face) and wave, beams (from the point
  of the ray nearest the target), weave walls, trails, rune triggers, reactions' spread, and
  every `nearestFoe` (aim assist, homing, chain, ricochet, familiars) need a clear line. A
  missile that meets a wall ends at the wall's face (its burst stays this side); a lobbed bomb
  meets a wall and bursts there; rain never falls past a wall from where it was called.

### 31.2 Hits stun (`combat._hitStun`, statuses in `src/magic/status.js`)
Every blow stuns for a moment, through the Weave's status system (so every controller obeys
it: statuses hold `lockTime` and stop `moveIntent` each step, and break a held weave).
- **Flinch** (`flinch`: 0.3 s, no step and no swing; `stack: 'keep'`, so a second blow neither
  stacks nor renews it; 0.22 s immunity after): every sword hit and every weave hit that is not
  a tick. A flurry stuns a foe for about half the time and leaves windows to act.
- **Reel** (`reeling`: 0.6 s, stars at the head, 1.1 s immunity): heavy blows (the sword's
  finisher, the strike's fist, a bomb, a rune, a heavy missile) and any weave charged past half.
  Tagged apart from Stone's `staggered`, so a blow sets off no earth reactions.
- **Pin** (`pinned`: a 0.15 walk while the ray is on them, renewed by each beam tick, gone a
  third of a second after it leaves): `magic.hit` marks a beam tick `pin`.
- Bosses and super-armored foes shrug off the flinch, reel for a third as long (control `cc`)
  and are pinned half as hard. The player keeps the short hurt pose they always had; without the
  Weave (tests of combat alone) everyone does.
- `stack: 'keep'` and `quiet` (no flourish, no `status_applied`) are new status fields.

### 31.3 Strike and heavy spells break things (`src/world/breakables.js`, `src/world/broken.js`)
The player's blows land on the world's props as well as its people (everyone else's pass over
props as before). Missiles and rays stop at the first intact prop they meet; bursts, rings,
cones, the strike's fist and wave reach every prop in them (never through a wall); the sword's
arc reaches the props in front of it.
- **Damage builds up** on a prop (`o._dmg`, not saved): a blow counts its damage, x4 for a
  strike's fist, x3.5 for a heavy blow (a bomb, a rune, a heavy missile), up to x2 more when
  charged; a sword blow counts half and never fells a tree or cracks a rock (the work swing is
  the axe and the pick). Small blows chip: the prop jolts a pixel, chips of its material fly, a
  knock. Toughness (`BREAKABLE`): tree 56 (one Strike, a bomb, ~6 bolts, ~2.5 s of beam), rock
  48, cart 40, woodpile 24, sign 20, fence 18, barrel 16, crate 14, bush 10, hay 10, sack 8,
  berry bush 8, pot 6.
- **Trees** fall away from the blow (`Tree.fell(dir, onLand)`, drawn turning about its foot
  for `FALL_SECONDS`), leave their stump, and when they land a dust cloud and their logs (the
  2–3 wood a chop gives) lie along the trunk to pick up. They grow back in a day, as a chopped
  tree does. **Rocks** crack to rubble and give their stones; **berry bushes** are torn and
  give their berries; both come back as they always did.
- **Other props** (fences, barrels, crates, carts, signs, woodpiles, pots, sacks, hay, bushes)
  burst into debris (`state.broken`: drawn as planks, shards, cloth or straw in the prop's own
  colors; not solid, not interactable, no baked shadow), a pixelfx dust cloud in the material's
  colors (`playDust`), chips, sometimes a little wood. A broken fence's neighbours lose the rail
  to it. Mended two days on (`MEND`; bushes grow back in one) unless someone stands there.
  Until then nobody leans on it or works at it: a villager's `near` and work props skip the
  rubble (`npc.js` `spotFor`), and a broken seat seats nobody (`rest.js` `seatFor`).
- **Never**: buildings (tiles), doors, windows, beds, chests, lamps, hearths, wells, anything a
  story needs (`story: true` on the object; `unbreakable` likewise; every sign of a boss on its
  trail, `trailBoss`: the toll board, the scored trunks, §32.4), the notice board and signs
  hung on buildings. **Chests** (round 13 x 14a): nothing that holds an inventory ever breaks.
  A blow (Strike, a heavy weave, the sword) neither opens nor spills a chest; a locked one
  keeps its ways in (§32.6: its key, its keeper, or Force the lock at the chest with the use
  button, theft if it is someone's), and its contents are never lost or doubled. A prop you can look at (the Holloways' barrels, the thatching reed, Pip's
  treasure crate) breaks like any other: its rubble has nothing to read, and its words come
  back with it when it is mended (the author: "a strike and a heavy spell should break trees
  and also anything else").
- Saved: `state.broken`/`mendAt` and the trees' and rocks' own `depleted`/`regrowAt` ride on each
  object's state; a load redraws the fence rails. Bus: `prop_broken {object, by, kind}`,
  `object_mended {object}`.

### 31.4 Training dummies (`breakables.js` `trainOn`)
The dummy by the guardhouse takes the sword and every weave: each blow shows its number (crits
too, a beam's ticks pooled), a hit spark in the blow's colors, and the dummy rocks on its post.
Each blow that lands teaches `TRAIN_XP` (1; a tick a quarter), shown as a rising "+N xp", up to
`TRAIN_DAY` (40) a day per dummy; then it says it has taught all it can today. It never breaks.
With nothing alive to fight, the sword turns toward a dummy or prop just in front
(`Player._findProp`). Bus: `dummy_hit {object, by, amount, crit}`.

### 31.5 Interior lights stay inside (`src/render/lighting.js` `roofSeen`)
A light whose source stands under a roof (a building's tiles above its two front-wall rows)
shows only as much as that roof lets through: `1 - roof._alpha`. Outside, the roof is opaque
and the altar, candles, hearths and forges inside light nothing, so they never glow on the
roof; walk in, the roof fades (`map.drawRoofs`) and they shine. Windows, lamps and signs on
the front wall are outside the roof and glow to the street at night. It applies to every light
the renderer collects (objects, actors, flashes), in all three passes (the light map, the
night lift and the glow). The witnesses' light (`witness.js` `lightAt`) keeps the same rule
for every light, objects and entities alike: a lantern carried or the ember-ring (§27) under a
roof lights its room, never the street outside the wall (round 13 x 14a).

**Round 13 x 14a seams.** The wider world (§32) keeps every rule of this section at its
negative tiles: Brindlecombe's walls and doors, the ruins, palisades and thickets stop a blow,
an eye and the use button (`wallTile` reads `map.blocksProjectile`, which the wilds' tiles
fill like the vale's); Brindlecombe's houses have roofs, so whatever lights under them stays
inside; the square's rain barrels and crates, the graveyard and lookout fences, the east
fork's cart and barrels break and mend as the vale's do and save by their positional ids
(`barrel@-312,43`); a beam pins a wolf in the deep wood as anywhere, and a boss on its trail
resists as Varek does. Tests: `tests/v11_seams.test.mjs`; in the browser
`node scripts/seams_play.mjs`.

Tests: `tests/walls.test.mjs`, `tests/hit_stun.test.mjs`, `tests/breakables.test.mjs`,
`tests/interior_lights.test.mjs`. In the browser: `node scripts/world_check.mjs` (each scene by
touch sideways and upright, and on a desktop; screenshots in `screenshots/world`).

---

## 32. The wider world, on foot (round 14: "the map is really small. If you are going to add other places that I can go, do not make it teleportation. Make me walk there and expand the map into the lore.")

### 32.1 One map around the vale

The world is one tile map from x −384 to 255 and y −288 to 119 (`WORLD_X0`, `WORLD_Y0`,
`WORLD_W`, `WORLD_H` in `src/core/constants.js`; edges on 16-tile chunk lines). The vale
keeps tiles 0..159 × 0..119, so every save, mission point and object id keeps its meaning
(ids are positional). `TileMap` and `ObjectManager` take an origin (`x0`, `y0`) and index
through `map.idx(tx, ty)`; queries take world tiles, which go negative west and north of
the vale. The camera, renderer, pathfinder, ground painter and spawner all respect it.

`worldgen.js` lays out the vale as before (its builder never writes outside 0..159 ×
0..119) and then calls `buildWilds` (`src/world/wilds.js`), which borrows the vale
builder's tools with world bounds. The layout is data (`src/world/wilds_layout.js`):
roads (`ROADS`), the walkable land as corridors along them and open places (`LAND`, with
half-widths), regions (`regionAt`: heath, grey, wood, pine, foothill, snow, east), waters
(pools, rivers, fords) and the named places (`P`). Inside a corridor is open country,
then five tiles of thick walkable wood, then the wilds' wall (thicket, or cliff on the
mountain), roughened so no edge runs straight. The vale's ring of edge trees is left out
only at three seams (`SEAMS`), where the roads walk on.

### 32.2 What is out there, and how far

- **West**, the King's Road across the western heath: the dead waystone (Lyra's, a mile
  out), Bracken Ford, the Long Mile (a lit waystone: rest and safety), the west fork,
  the Saltmere road to the Greyford (the bridge is gone), and up the Brindle lane,
  **Brindlecombe**: open doors, a cold wardstone with new candle stubs, a chapel, five
  houses to loot, graves, the grey over it all.
- **North**, the old Crown path from the heart of Whisperwood: the deep Whisperwood, a
  Lanternwright marker stone, a mountain stream, the treeline camp (Hess's lean-to, a
  wardrunner's cache), the switchbacks of the Hollowcrown, and the **Crown Ring**: nine
  stones in snow round the green circle where the stranger lay.
- **East**, round the far shore of Mirror Lake: the **Cinderwick fork** with its burning
  waystone and a carter's cart, the bandits' lookout above it, the oil track buried under
  a slide, the Owlsend track closed by fallen pines.

Walking from the square at full pace (paths measured by `tests/wilds.test.mjs`): the
dead waystone ~30 s, the Long Mile ~55 s, Brindlecombe ~90 s, the Greyford ~100 s, the
treeline camp ~50 s, the Crown Ring ~80 s (more in snow), the Cinderwick fork ~40 s. Snow
(0.8), fords (0.7), scree (0.88) and heather (0.94) slow your feet (`tiles.js` `speed`);
the vale walks as it always did.

### 32.3 The map

`src/ui/world_map.js`, opened with **N** or Menu → Map: the world one pixel a tile, what
you have not walked under a dark wash (`game.travel` keeps 8×8-tile fog cells as a
bitset: the save grows by about a kilobyte), names of places you reached, lit waystones,
you, Lyra, home, the mission objective, the ember-ring where your coins lie (any entity
of type `ember_ring`, or any entity with `mapMark()`), and the bosses you have heard of.
Drag, pinch, wheel or +/− to zoom, "Me" to come back; the tools sit over the chart so a
phone held sideways keeps its height. With a mouse the panel is drawn at Interface size
(§14, CSS `zoom`): a click and a drag divide screen pixels by the canvas's own zoom
(`canvasZoom`), so the mark named is the one under the mouse and the chart follows it one for
one. Home on the map is the bed the Home pointer leads to (`homeBed`). Menu → Map has the
flag icon (round 13 x 14a).

### 32.4 Bosses you can find

`src/world/boss_trails.js`. Every boss has a trail: the villagers who would know tell
you when asked "Heard anything out there?" (and then talk of the roads beyond); the
notice board warns of the quarry pools, the camp and the ruins from the first morning;
signs stand on the way (slime smears up the quarry trail, claw-scored trunks to Greyjaw's
den, the toll board on the shore trail, the humming dock end, bones at the ruins gate)
and looking at one marks its boss; seeing an arena marks it; a boss mission marks its
boss; after the first lesson the village talks of the Mother of Slimes (the first boss,
pointed to on day one). Marked bosses show on the map with their names. Events:
`boss_heard { id, from }`, `place_reached { id, name, first }`. Round 16 (§41.2): the three
great ones of the wider world have trails too, out there along their own tracks (rimed
trunks, scorched stones, struck stones), a warning post where each track leaves the road,
and a warning before the arena itself (`boss_warned`).

### 32.5 Living with a bigger world

- **Spawns**: a wilds zone (`near` in tiles) fills only while you are near and lets its
  creatures go when you are far; nothing turned spawns in a lit waystone's light
  (`map.safeSpots`).
- **Objects**: those within 40 tiles of you update every step; the rest take turns (an
  eighth a step, with eight steps' time), so far timers still run.
- **Paths**: journeys out in the wilds route along the roads (`map.roadGraph`, short
  searches per leg); the vale's own paths keep their single search.
- **Weather**: the grey over Brindlecombe is one flat wash; snow falls on the
  Hollowcrown (`weather.localFog`, `weather.localSnow`, set by `travel.js`).
- **Knowledge**: every place has a location entry, a lore page (the Book's "The Roads
  Beyond" chapter) and road talk; `travelPlugin.promptContext` tells Claude where you are.

### 32.6 Chests you can open

`src/world/containers.js`. Chests have locks: a key (`keyId`), a keeper (`keeper`), an
owner. No key: the keeper may open it (Lyra opens her own trunk for someone she trusts),
or you may break the hasp with a pickaxe (round 15, §40.9: the hasp is iron, and iron
yields only to its tool). Forcing or emptying someone's chest is theft (`crime`, kind
`theft`, `owner`). Rowan gives the watch's footlocker key for Hold the Line. Loot
(bandits', Brindlecombe's) is free. Forcing is done at the chest (the use button, then
Break the hasp, with a pickaxe in the pack): a Strike or any other blow never opens, breaks
or spills a chest (§31.3).

### 32.7 Footsteps by ground

`src/world/footsteps.js`: `surfaceAt` (grass, dirt, stone, wood, water, sand, snow) picks
`step_<surface>` (code-made in `src/ui/sfx.js`). Your own steps are the loudest; anyone
walking near you treads softer and fades with distance; splashes in fords, puffs in snow.

### 32.8 Harder missions

Mission foes scale with your level (`toughen` in `src/missions/system.js`: one more every
three levels, more health and bite, a scarred leader for a pack of three or more). Boss
missions now ask you to follow the trail, clear the brood or the pack, or take the
lookout first; Hold the Line is a line to hold; The Count sends you to Brindlecombe.

### 32.9 A shop that buys what you carry (the author: "a shop to sell my stuff")

Gale's Goods buys anything worth anything: Garrick's own prices for what he names
(`shop.buys`), and a share of its worth for any other item of value (not keys, quest items
or coin). The shop's sign says so. Round 14b's full shop (four merchants by taste, one
stock, haggling, stolen goods) is §36.2.

### 32.10 People grow older (the author: "make people age as well")

`src/world/calendar.js` (`game.calendar`, saved by `calendarPlugin`). Hearthvale's year
turns every 12 days. Everyone has a birthday (a day of the year fixed by their name); on
it they turn a year older: the profile's `age` (which every prompt and line reads) and
Lyra's soul age change, a `birthday { id, name, age, day }` event goes out and the village
hears of it. Children grow up with the rest; who is a child is decided by age (round 14b,
§34.2: `isMinor`, under 16), so a child stops being one on the birthday that makes them 16. Round 14b (§36.3): seasons, the pace setting, Petra's
reckoning of the stranger's age, looks that follow the years, and death of old age. Sleep (§19.8) jumps the clock at
most one morning ahead: the calendar is turned in `game.sleep` before its save, so a
birthday is never skipped by a reload and never had twice.


---

Round 14b (§33–§37): talking, freedom, the society, and the dark spell. The base (branch
`r14b/base`) laid the shared ground below; six workstreams build on it, each in its own
files: **talk** (§33.3), **party** (§34), **blood** (§35), **society** (§36), **soul** (§37)
and **polish** (the note after §37). Every caller of another workstream's API feature-detects
it (`game.party?.weighJoin?.(e)`), so any workstream may land first.

## 33. Round 14b's shared ground, and Talk (the author: "even if somebody really hates me, make me able to talk to them")

### 33.1 Plugin slots and sheets (the base)

- **Plugin slots** (`src/core/plugins/{talk,party,blood,society,soul,polish}.js`, each
  `export default []`, owned by its workstream alone). `game.js` registers every slot once,
  in one loop (`for (const p of [...TALK, ...PARTY, ...BLOOD, ...SOCIETY, ...SOUL, ...POLISH])`),
  so nobody edits `game.js` to add a plugin. An entry is either:
  - a **plugin object** (the `src/ai/plugins/registry.js` shape: `id`, `install(ctx)`,
    `update`, `onEvent`, `promptContext`, `serialize`/`deserialize`, `actions`, `intents`),
    registered when the Game is built and installed with the world (before village life,
    murder and party exist: reach those lazily or on `game_start`). It may carry
    **`order`** (a number, default 0, lower restores first); party honours it in game.js
    deserialize (blood's body re-lay before Lyra's companion state); or
  - an **installer function** `(game) => void`, run at the end of `game.buildWorld`, after
    village life, murder and party exist and before a save is applied (`game.slotInstallers`).
  The base's own plugins register beside the built-ins: missions, travel, the calendar and
  `provenance` (§35.4).
- **Sheets** (`src/styles/{talk,party,blood,society,soul,polish}.css`, a header comment each).
  `scripts/build.mjs` inlines `src/styles.css` and then every `src/styles/*.css` in sorted
  order; `index.html` links them in the same order; `tests/styles.test.mjs` and
  `tests/css_whole.test.mjs` check each sheet on its own (no conflict markers, braces balance,
  no spliced declarations). Each workstream adds CSS only to its own sheet; only party edits
  `src/styles.css` (the `.lyra-*` rename).

### 33.2 The rules every workstream keeps

- **Lyra the person, the companion role.** `game.companion` and `game.lyra` (a getter, and
  `lyraOf(game)` in `src/core/people.js` for code that may run on a test game) mean **Lyra
  herself**: her mind, her trunk, her parents. The ROLE is `game.party.holder` (§34.1), which
  may be Lyra, any adult, or nobody. Never read the holder where Lyra's own mind is meant, and
  never `game.companion` where "whoever walks with you" is meant. The rename of
  `game.companion` across the code waits until after this round.
- **Children** (`isMinor`, §34.2: under 16 by age) are never killable, never companions,
  never the Unkindling's target, never hurt when a village is emptied. Intimate acts need
  `canBeIntimate` (18 and over). Every workstream that touches killing tests it.
- **Sound and sight (Version 11).** Every new sound goes through the one rule for ears,
  `hears(game, listener, x, y, loudness)` → `'clear' | 'muffled' | null` (`src/ai/hearing.js`,
  §29.4: walls and shut doors muffle; hearing tells **what and where, never who**). Every
  new witness goes through the one rule for eyes (`src/ai/sight.js` over `murder/witness.js`
  `look`/`witnessesOf`, with `src/world/walls.js`, §29.2). Villagers act only on what they
  themselves know (`npc.knowsWanted`: saw it, came and saw, the victim told them, told face to
  face, or the bell); news travels only by meeting. Never a bare distance check for who hears
  or who knows. A person held silent (§37.2) makes loudness 0 through `voiceOf`.
- **Silence is shown, never a lock** (§23.3, decision D8). Every message is delivered and
  remembered first (memory, conversation, the said-today log, the Claude prompt or local
  rules); then they decide; silence is a visible act row ("Elda hears you. She says nothing
  and turns away."). Hate, fear, terror, grief, a murder, being hunted and cut ties never lock
  the chat; only death, being unconscious or downed, being out of earshot (`hears`) or a
  cutscene playing keep words from someone.
- No `alert()` or `confirm()`; every panel closable with a ✕ of at least 44 px; Lyra lives for
  herself and her lines never threaten.

### 33.3 Talk (workstream talk): the contracts

- **Talking to whoever is in front of you**: `ui.talkToNearest()` (nearest person in front,
  facing first, within earshot by `hears`) and `ui.talkTo(id)`. Party's HUD buttons call
  `this.ui.talkToNearest?.() ?? this.ui.chat.open(true)`. A tap or click on a person never
  opens talk (decision D3).
- **What a reply carries** (SAY_SCHEMA): `action` (null | turn_away | walk_off | flee | glare |
  cry | shove_past) and `act` (null | join | leave | follow | wait | fight | hold_back).
  `afterPlayerSays` calls `game.party?.onVillagerAct?.(e, act, reply)`.
- **The invite is decided before it is worded** (as `commitments.detect`/`decide`, §23.2).
  `playerSays` detects an invite (come with me, travel with me, join me) before any Claude
  call and asks `game.party?.weighJoin?.(e)`. Online the verdict goes into the task ("You
  have decided: you will come / you will not, because {why}. Say it your way."); offline its
  `.line` is spoken. On accept, `afterPlayerSays` calls `party.take(e)`. An `act: 'join'` with
  no detected invite is re-weighed by `weighJoin`: Claude never says yes while the game says
  no. `act: 'leave'` goes to `party.release`.
- **Personas**: a profile may carry `mind: { rules, brief(game, said), local(game, said) }`;
  `playerSays` uses it in place of VILLAGER_RULES and `sayBrief` (society's tempter).
- **Cited memories**: `chat.attachMemories` emits `memories_shared { who: 'lyra', ids }`;
  party keeps them in `mind.shared`.
- **Lines other workstreams add**, feature-detected in talk's prompts: `game.calendar?.
  briefLine?.(id)` (§36.3), `game.reputation?.titles?.({ knownTo })` (§36.1),
  `game.unkindle?.briefLine?.(id)` (§37.1).
- **Say aloud** (sound): who hears is `heardFrom(game, P.x, P.y, LOUD.talk, people)` by the
  hearing rule. Those who hear it `'clear'` get the words (memory, said-today, one batched
  Claude call for them all); `'muffled'` is a voice over there (what and where, never the
  words or who). A cry of "HELP!" said aloud is a cry for help: `cryLoudness(severity)` through
  `hears()`, telling what and where, and who only to those who see the caller.
- ***Acts* between asterisks**: `parseActs`; the game decides consent and outcome, the minds
  only word the reaction (D6). Intimate verbs need `canBeIntimate(game, target)` or the game
  refuses ("You don't."). A text act never kills and deals at most 1–3 hp. An assault act goes
  through `combat.assault(attacker, target, kind, { amount })` (a wrapper on `_recordCrime`):
  known only to those who see it (the sight rule, `murder.screenCrime`), its cry heard by the
  hearing rule.
- **Cut ties and the parting scene**: words still reach a gone Lyra within 16 tiles (D9) and
  she answers as she feels; her leaving is a scene with her reasons and a letter; the village
  learns of it from those who heard her words clearly (`hears`, `LOUD.talk`) and then by
  meeting, never all at once.

### 33.4 Every place a talk could lock, and why it no longer does (talk, T-A0)

The audit of round 14b (grep of `src/` for lock wording, and every `return` in the chat's
send, sendToVillager, selectTarget and applyTarget). Each row is fixed, a spoken line (their
own words, allowed), or a physical reason. `tests/talk_gates.test.mjs` keeps it so: a matrix
of feelings (terror, dread, wanted near, mourning, wronged, cold, opinion 0, asleep, a
"Butcher" title, Lyra left and gone) in which the words are always kept and an answer or a
shown act always comes; only dead, downed, far, walls and a cutscene give a reason; and a
static grep for "won't talk to you", "will not talk", "beyond a word", "can't talk",
"catch that", `refusesTalk`, `'refuses'`.

| Where | Was | Now |
|---|---|---|
| `chat_target.whyNotHeard` | 'gone', 'downed', 'far', 'walls' (distance and roof) | only `dead`, `downed` (or unconscious), `cutscene`, `far`, `walls`; words carry by the hearing rule (`hears`) as well as the roof; asleep is never a reason; `notHeardText` words each as a body, never a feeling |
| `village.playerSays`, terror and dread | an early return with a local fear line: no Claude, no `afterPlayerSays` | `heard()` first (their talk row, and a note when asleep), then their own mind: Claude is told "you are terrified of them…" / "never at ease"; a warm line in a frightened mouth falls back to their fear; offline the fear banks; `afterPlayerSays` always; the flee is their `action` |
| `TalkSession` | "X doesn't seem to catch that." / "seems lost in thought" | silence is an answer (`ok`, `silent`, the act as the line); a fault or a timeout reads "X hears you, and takes a moment over it without a word" / "…is a long while finding an answer"; the words were already theirs |
| `chat.send` (Lyra) | "Lyra didn't catch that. Try again in a moment." | the brain records the words before anything else; a fault shows her hearing it (`silenceAct` kind 'heard') |
| chat toasts and `partingLine` | "is hurt and can't talk" | "is down and can't hear you now", "is dead", "can't hear you through the walls" |
| `brain._unreachable` | 'gone' for a removed Lyra | `dead` ("Lyra is dead."), `far`, `downed`, `cutscene`; gone hears within 16 tiles (D9); `reflect` keeps no diary for a dead Lyra |
| `autonomy_consent` gone veto | above the talk pass-through: promises and notes to a gone Lyra were refused | words between them land first; requests still get her `no_gone` |
| `npc_dialogue.mainOptions` afraid | `[Back away]` only | `Say something` (focuses the free field), `Give yourself up` (wanted, at the watch; or hunted, anywhere), `Back away` |
| `npc.interact` on someone fleeing you | a shout, nothing else | `ui.talkTo(id)`: the chat opens to them; they answer in fear as they run, until out of earshot |
| `murder/lines.js` mournGreet | "I can't talk. Not today." | "{who}… we buried {him} {when}. What is it?" |
| `village_view.canTalkTo` | unused feature test | deleted |
| `voices.js` Hobb | "Didn't catch that. This is my bad ear." | "Say it into this ear, the other one's gone to wax." |
| Spoken refusals (allowed) | Mira wronged: "I can't… I can't talk to you."; Pip grave; `left_reply` | their own words, an answer, not a lock |
| `ui.js` STATE_LINES gone, `lyra_view` blurb, `hud.js` farewell, `mind_panel` | "has cut you out of her life" | descriptions, not locks (party owns the HUD and the People view; the words say she still hears you) |

Silence (§23.3) now also has **actions**: a reply may carry `action` (turn_away, walk_off,
flee, glare, cry, shove_past); an empty say with an action is a silence shown as that action
("Bram hears you. He says nothing, and walks off without looking back."), done in the world
(`village.doAction`); with words, the action is a narration row after them. An empty say
with no action is no answer: their own words instead. A silence is remembered by them ("you
said … to me, and I gave you nothing back").

**Lyra cut off (gone), the way back** (T-A2, item 4): she hears within 16 tiles (she keeps
12 away, so walking up is always heard); `gone_reply` (mostly silence, "No.", "Go.", "I
heard you.") offline; her gone bark is never a reply (only when the player has not spoken
in 10 s). An apology is weighed harder than a companion's (`_goneApology`: never believed
within two days of the last blow); a believed apology, two days, and a good deed she sees
(any positive ledger entry since) move gone to **left** (`goneWayBack`, the one step
`setCompanionship` allows out of gone: `flags.lyra_gone` is cleared and her words stay in
`flags.lyra_farewell`); from there the old amends path applies. She never rejoins on her
own while gone. `answerGone(game)` (her_state.js) gives her spoken no for asks made while
she is gone or left. An old save's `lyra_gone.farewell` moves to `lyra_farewell`.

### 33.5 What talk built (round 14b)

- **Say aloud** (item 2; `village.sayAloud`, the chat's "Everyone (n)" chip, `'@near'`):
  who hears is the hearing rule (`heardFrom` at 120 px in the open, a shout, all capitals
  or "!", twice that; a wall leaves a voice, never the words, and a shout heard that way
  leaves them uneasy of a place). Everyone who heard it clearly keeps it (their talk, a
  note "you said aloud…", an opinion move for a threat, an insult or a kindness; a threat
  said aloud is a `threat` rumour with every hearer a witness). At most four answer, chosen
  named first, then the strongest feeling, then the nearest, in ONE batched quick call
  (`buildAloudTask`, `ALOUD_SCHEMA`, `coerceAloud`; at most every 6 s and 60 a session), else
  their own rules; the one named answers as if spoken to (commitments apply). Lyra hears
  through her mind and answers once, through her brain, when named or your companion.
  "HELP!" shouted is `call_for_help { victim: 'player', attacker: null }` through
  `npc.onCallForHelp` and `hears()`: what and where, never who.
- ***Acts*** (item 3; `src/ai/social/acts.js` `parseActs`, `acts_effects.js` `decideActs`):
  kinds affection, intimate, respect, offence, assault, threat, neutral. The game decides
  consent (villagers by opinion, familiarity and fear; Lyra by trust and affinity, and only
  together) and outcome before any mind words it; the brief says "They do (an act, not
  words): *…*. It was unwelcome to you."; Lyra's context has "# {player} does". Intimate acts
  need `canBeIntimate` (18+): below it, "You don't." and no mind is asked. Every assault by
  hand goes through `combat.assault(attacker, target, kind, { amount, knockback })`: 1–3 hp,
  never the last of it (no one is ever downed by a text act, a child least of all), the
  'damage' event so they react as hit (their own onHurt), and the crime known only to those
  who see it (`murder.screenCrime`), blood's rules either way. A lethal verb is only a threat. Rumours by sight:
  `unwelcome`, `spat_at`, `slapped_lyra`, `threat`. Lyra's deeds: `affection_welcome`,
  `kissed_unwelcome`, `touched_unwelcome`, `slapped_lyra`, `shoved_lyra`, `bowed`. The chat
  shows an italic act row and an act bubble over the player (bubbles kind `'act'`).
- **Cut ties, for anyone** (item 4): `village.noteCutTies(id, why)` (party calls it when a
  villager companion leaves in anger) makes them cold (standing) and says so in their brief;
  they still hear every word. `amend`: an apology, then help or a gift, mends it. Saved as
  `village.cutTies`.
- **The parting scene and the letter** (item 5; `src/ai/mind/autonomy_parting.js`): on a
  move to left or gone she walks up (follow close, then stays), says 2–4 lines with her
  real reasons (her ledger, her reason; Claude's within 15 s, else hers), the chat opens to
  her for 25 s (`ui.talkTo('lyra')`), the player's answer reaches her mind and changes her
  last line, never the decision; then `lyra_letter` (a `'letter'` item, unsellable; text in
  `flags.lyra_letter`) into the bag, and she goes home. Afraid, in a fight, downed, or the
  player far off: the letter on the Wayhouse table. Walking 8 tiles off ends it; a save
  mid-scene ends it on load; a killed Lyra has neither. The bag's "Read" opens
  `letter_view.js` (a paper panel, the panel's 48 px close). It runs only in a world with
  the player's screen (`ui.talkTo`) or with `settings.partingScene` (tests).
- **Lyra's voice follows sight and hearing**: a place line only when the player is there
  with her and hears her clearly (`barks.withYouAt`); quiet while the player lies downed
  unless she sees them or is coming for them; a sound she hears and did not see (a cry, a
  blow) turns her and she says so (`heard_sound`, `heard_muffled`), never who.
- **Lines from other workstreams**, feature-detected in talk's prompts: the calendar's and
  the Unkindling's `briefLine(id)` (villagers and Lyra), `reputation.titles({ knownTo })`
  (villagers), and `npc.uneasy` (blood saves it): "Earlier today you heard a scream from
  the Ember Kettle, and never saw what it was… You do not know who.", and in their own
  offline answer to "how are you?".

## 34. Party and People (workstream party; the author: "I want to be able to take anyone as my companion")

### 34.1 The companion role (`src/core/party.js`, `game.party`)

Built in `game.buildWorld` after the people exist (`installParty`), saved as `party` and
restored last in `game.deserialize`.

- **Now (the base):** `holder` (the entity holding the role, or null when you walk alone),
  `holderId`, `isCompanion(e)` (entity or id), `canHold(e)` (a person, Lyra or one of the
  eighteen; alive, present, not absent or dead, an adult by `isMinor`, not the player),
  `set(id, why, by)` (the one place the holder changes), `serialize()` → `{ v, holderId }`,
  `deserialize(d)` (no block: an old save; the holder is Lyra while her companionship is
  together or wary, else nobody; a saved holder who can no longer hold it is dropped).
- **Bus:** out `companion_changed { from, to, why, by }` (ids or null). In:
  `companionship_changed` (Lyra together or wary takes the role when it is free; apart, left
  or gone releases it when she holds it; she never takes it from someone else),
  `villager_killed` and `villager_died` (the holder's death releases it, why `'died'`).
- **Built by party** (contract, feature-detected by everyone):
  - `invite(e, { text, by })` → `{ decision, why, line, terms, narration, ok }`: their own
    mind decides. Lyra by her own will (`mind.evaluateRequest({ action: 'rejoin' })`, then
    `autonomy.rejoin({ asked: true })`); her yes takes the role even from someone else, who
    goes home (`'replaced'`). A villager by `weighJoin` (§34.4); on a yes, `take`.
  - `take(e, { why, by, terms })`: one at a time; the previous holder is released with
    `'replaced'` (Lyra goes her own way: "You walk with Bram now. I have my own day to get
    on with."). A villager gets a `CompanionDuty` (§34.4) and is marked away in village life
    (`markAway(id, { reason: 'companion' })`, renewed each day) so no missing chain starts.
  - `release(why, { line, by, quiet })`: whys `dismissed`, `left`, `gone`, `died`, `night`,
    `hurt`, `fear`, `opinion`, `grievance`, `work`, `replaced`. A villager says their line
    and their day resumes; `gone` also calls `village.noteCutTies(id)` (talk, feature-detected).
  - `ask(cmdId)` → `{ ok, refused, verdict: { decision, message }, message }` (alone:
    `{ ok: false, alone: true }`, nothing shown): Lyra through her own `evaluateRequest` and
    the action registry; a villager through `duty.request(cmd)`.
  - `weighJoin(e)`; `canTake(e)` (the role is free or theirs); `onVillagerAct(e, act, reply)`
    (talk's `act`: `join` is weighed again by the game, never taken on a mind's word;
    `leave` releases; `follow`, `wait`, `fight`, `hold_back` are orders to the holder).
  - `guardLyra()`: Lyra's own plans may bring her back (`setCompanionship` to together or
    wary); while someone else holds the role her return is turned aside (she says so if
    near, once a day). Talk's own `party.canTake(lyra)` check in autonomy makes it redundant.
  - `bouncing(state)`: the UI asks it so a turned-aside return is never announced.
  - `update(dt)` (stepped by the party slot plugin, `src/core/plugins/party.js`): the
    catch-up watchdog. Lyra holding the role, following, more than 40 tiles behind and out
    of sight for 4 s blinks to a spot near you out of view (`steering.teleportNear`).
  - Listens also to `crime` (a villager companion who SEES you assault or kill someone, by
    the witnesses list or `canSee`, walks off: `fear`, or `gone` for a killing or a blow on
    them), `damage` (struck by you on purpose: `gone`; a weave's splash, `accident` or
    `magic` without `deliberate`, is not a blow), `memories_shared` (§34.5), `new_day`.
  - Saves `{ v: 2, holderId, duty }` (the duty: directive, stance, terms, since, missed work).
  - Helpers: `holderOf(game)` (the holder; a game without a party reads Lyra while she walks
    with you), `isParty(game, e)` (the player or the holder), `isLyra(game, e)`,
    `lyraDead(game)` (`flags.lyra_dead`, `murder.isDead('lyra')`).
- **NPC hooks** (`src/entities/npc.js`, the only lines party needs there):
  - `npc.duty` (null, or `{ step(npc, dt, tick) }`): `think()` runs
    `if (this.duty?.step?.(this, dt, tick) !== undefined) return;` before the day's routine
    and social life (after flee, fight and help, and after standing still for a talk).
  - `startFight(target, { anchor, leash })`: `fightAnchor` (a point or an entity that moves,
    like the player a companion guards) and `fightLeash` (px) replace the post and
    `GUARD_LEASH` for that fight; `fightStep` measures the leash from `fightAnchor ?? post`.
  - `endFight()` returns to mode `'duty'` when `this.duty` is set, else `'routine'`; mode
    `'duty'` makes village life and pair talk leave them be, as any busy mode does.

### 34.2 Who is a minor (`src/core/people.js`, decision D1)

- `ageOf(game, who)`: the calendar's age (`game.calendar.ageOf`), else the profile's, else
  Lyra's base age; null for the stranger, who does not know their own. (An actor's own `age`
  field is seconds alive, for its animations, and is never read.)
- `stageOfAge(age)` / `lifeStage(game, who)`: `'child'` under 13, `'teen'` 13–15, `'adult'`
  16–64, `'elder'` 65–79, `'frail'` 80 and over.
- `isMinor(game, who)`: age under `MINOR_UNDER` (16). Build `'child'` or `'teen'` counts only
  while the age is unknown, so Tansy (build `'teen'`) is a minor at 15 and an adult at 16.
  `npc.isChild` (helpRole's "children run", `nearestChild`) calls it; murder's `canKill` and
  the finishing blow's refusal read it; party's `canHold` reads it.
- `isAdult(game, who)`: a person who is not a minor (the player is one).
- `canBeIntimate(game, who)`: `INTIMATE_FROM` (18) and over: Tansy at 16 and 17 and Tilly at
  17 are adults to every system but this one.
- Each cut-off is one constant: raise `MINOR_UNDER` to 18 and every rule follows.

### 34.3 What party shows (`src/ui/companion_view.js`, `hud.js`, `bubbles.js`, `world_map.js`)

- `companionView(game)` (pure) → null when you walk alone, else `{ id, name, portraitKey,
  expr, hp, maxHp, downed, status, stance, isLyra, cs, standing, rel, barTitle, jobs,
  askLabel, cardTitle }`. Lyra's standing is her companionship (with trust and fear);
  a villager's is their opinion of you (`opinionLevel`).
- The HUD card (`.companion-card`, `.companion-wrap`; the old `.lyra-*` classes and the
  fold are gone) is drawn from it; alone there is no card, no Ask bar and no orders, and
  the UI root carries `no-companion` (else `has-companion`). The corner Talk (T) button
  (`.hud-talk`) stays in every state and calls talk's `ui.talkToNearest`.
- A tap on the card, or Tab, opens People at the holder (`ui.openPeople(id)`; `openMind`
  stays as an alias for scripts).
- The off-screen edge badge, the map's dot (`kind: 'companion'`), the bubbles pinned to the
  edge, the bodies bubbles keep clear of, the toasts' avoidance and the fallen-carry home
  follow the holder. Nothing of Lyra's is pinned on screen while she is not with you: her
  level-up, down and revived toasts, overheard talk and unprompted lines show only while
  she walks with you or is near (16 tiles), and her morning diary page only if she slept
  under your roof (it is then marked read: `flags.diary_read`).
- Sleep heals the player, Lyra and the holder; the holder wakes beside you only if within
  20 tiles when you lay down; Lyra far away slept at home (`comeHome`).
- The clock reads `game.calendar?.dateLabel?.()` (§36.3) when society brings it.

### 34.4 A villager companion (`src/entities/npc_companion.js`, `npc_companion_lines.js`)

- `weighJoin(game, npc)` (the game decides before any mind words it): refused for a child
  (the game says so: "Pip is a child. Children do not go on the road with you."), the dead,
  the downed or absent, terror or dread (`murder.fearOf`), a player they know is wanted, a
  fresh grievance (weight 6+) or a wrong today, the night (their own schedule says sleep,
  or 21:00–6:00), a post kept (Rowan and Wys on watch, Elda with Pip), the frail (80+),
  under half health. Else a score: opinion + familiarity × 0.15, −10 for an elder, +5 for
  the trained, −15 during their working hours: 65+ accept, 50+ accept on terms ("home by
  dark"), else refuse (busy, or not with you).
- `CompanionDuty` (`npc.duty`, through the F5 hook): follows a little behind you (running
  to keep up: speed ×1.6–2.3, and behind a faster stranger as fast as you go, up to Lyra's
  own top run, `TOP_RUN` 128 px/s, §39.4), waits where asked, steps out of the sword arc
  (`swordArcPush`), catches up from 30+ tiles behind out of sight, and fights what threatens
  you both (`foe()`: hostile to you or them, within 150 px, seen through the sight rule;
  `defend` only what comes at you): provoked by the foe and `startFight(foe, { anchor:
  player, leash: 200 })`. Their own `perceive` is wrapped while on duty so a fighter holds
  their ground beside you instead of fleeing (`attachDuty` / `detachDuty`).
- `fightAbility`: 2 trained (the watch, the huntress, profile combat), 1 able (an adult),
  0 none (elder, frail, the chapel's keeper). "Fight" from a non-trained, non-strong person
  becomes "Defend"; anyone with no ability stays out of it.
- `wantsToLeave()` every two seconds: bedtime (or dark, on terms), under 30% health after a
  fight, opinion under 35, a fresh grievance or a wrong today, fear, being known wanted, six
  game hours of missed work. They say a line in their own voice and `release(why)`.
- Missions ask whoever walks with you along (`askCompanion`: saved as `s.companion { id,
  answer, why }`; an old save's `s.lyra` migrates); a boss fight asks them
  (`companionJoins`); the bag's right column gives them gifts (`npc.receiveGift`); the
  Oath price binds to them; the holder answers first when you fall and carries you home.
- A villager companion is in the party and stays lawful (`combat.isParty` vs
  `combat.isLyra`): hitting them is assault.

### 34.5 People (`src/ui/people_panel.js`, `src/ui/people_view.js`)

- Tab, M, a card tap or Menu → People. A list (left on a computer, a strip on a phone): You,
  Lyra (first while she matters most, a memorial once dead), the holder, then everyone met
  (familiarity, facts told, talk, a gift, or having walked with you), with ages.
- You: how Hearthvale sees you (`villageFeeling`), what people say (`rumorsAboutPlayer`),
  each villager's view, titles (`reputation.titles`, feature-detected).
- Lyra: you and her (ledger, promises), how she sees you, her life (timeline, goals she said
  aloud), what she shared, "N things she keeps to herself", her knowledge as told (her
  theories and rumours counted), secrets she told at the bond they need, diary pages read
  (closed dates for the rest), who she is (read only). Dead: her last page, her last words,
  how the village speaks of her.
- A villager: what they told you, talk, a grievance, their last gift; how they see you;
  their life (role, age, what they are doing now; never the profile's private description).
- Actions: Talk (`ui.talkTo`, feature-detected), Invite to travel / Ask her to travel with
  you again (`party.invite`), Go home, thank you (`party.release('dismissed')`), and the Ask
  row (orders; Jobs while it is Lyra).
- `privacyOf(entry, ctx)` (private by default): a memory shows when it is about you and in
  `mind.shared` (saved) or cited in the chat; a secret once told and at its `revealAtBond`;
  knowledge you or someone told her, or lore; a diary page once read. Left or gone, nothing
  new becomes shared (talk's `memories_shared { who, ids }` is ignored); what was stays.
- No soul editing: the Mind panel's Soul and Data tabs, the import and `ui.resetMind` are
  gone; Settings → Minds → Back up saves her mind as a file.

### 34.6 A dead Lyra (the person side of item 7; the killing itself is blood's, V-7)

When `game.murder` records her death (`murder.dead.lyra`) or `flags.lyra_dead` is set:
`Companion.update` runs nothing of hers (no mind, plans, behavior or light) and never
knocks her out or gets her up; her body is knelt by and lifted through murder's body rules;
the role is released (`'died'`); scenes that need her (`lyraState` → reason `'dead'`),
her lessons (`lyraWith` → `'gone'`), her eyes (`missions/lyra.js sees`), boss fights and
the carry home skip her; the Maren quest's state is the game's (keyed by game), so the
story goes on; People shows her memorial.

## 35. Violence (workstream blood; the author: "the people should fight me, not just let me kill their whole village")

As built by blood (round 14b). Every new sound or witness rule goes through the one rule for
eyes (`src/ai/sight.js`, `murder/witness.js`) and ears (`src/ai/hearing.js`); nobody acts on
a bare distance. Children (`isMinor`, under 16) are never killable, never hurt.

### 35.1 The record of a death, and who can die (`src/murder/murder.js`)

- `kill(v, killer = player, opts)` or `kill(v, opts)` (opts with `killer` to name another).
  `opts.cause` (default `'killed'`), `opts.silent` and `opts.unmarked` (§37.2), `opts.by` (an
  id when no killer entity is given). Returns the record, or null.
- **Who can die.** `UNKILLABLE` is gone. `isPerson(e)`: a villager, Lyra herself
  (`lyraOf`), or whoever holds the companion role. `canKill(v)`: a person, not dead, **not a
  minor** (`isMinor`, by age; Tansy at 16 can). `finishTarget` takes any downed person (a
  downed lock-on target first); `onAttackPress` refuses only a child ("No. Not a child.").
  Lyra has her own first warning (`flags.finisherWarnedLyra`); the last stand's burning
  minute (`prices.burning()`) asks nothing.
- **A dead Lyra.** Every `murder/lyra.js` entry does nothing (`lyra(m)` is null): she never
  learns, grieves or is asked about her own death; scenes, grief's line-up, the hearing and
  telling loops skip her. `layBody` holds a killed non-villager still (instance `update`,
  `interact`, no light) unless the companion has `isKilled()` of its own (party's
  companion.js). `village_life.markGone` takes PEOPLE (an unseen killing of Lyra makes her
  missing). `HEIRS.lyra` (the far lamps to Hobb), `KEEPSAKES.lyra` (her trunk to Wenna:
  containers.js `ownerOf`), `STAND_INS.lyra = []`: her own missions close (status
  `'closed'`, never offered again; missions/system.js) and a talk step to her passes.
  `murder.deserialize` runs after the companion's and re-lays her body (game.js order).
- **She can be caught.** Running from the stranger Lyra goes 1.45 x 80 = 116 px/s against the
  stranger's 76; after 6 s she is winded to 0.55 of her pace (about 64 px/s) until she has
  stopped running 10 s (`murder.tireFlight`). Villagers already run slower (40 x 1.75 = 70).
- The record (`murder.dead[id]`) carries `by`, `cause`, `provoked`, `silent`, `unmarked`,
  `natural` (the base), and from blood: `loot { rolled, items }`, `searched`, `finisher`,
  `newsWaits`, `caseWaits`, `mournedBy`, `lyraSawCarry`. Old saves read safely.
- **Events:** `villager_killed { id, entity, killer, by, cause, provoked, silent, unmarked,
  witnesses, place, x, y }` (Lyra and companions included); `villager_died { id, entity,
  cause, place, x, y }` (§36.3). Grief, the funeral and heirs listen to both; the tempter,
  reputation and the hunt only to `villager_killed`.
- **Telling, by meeting (round 14b).** An unseen victim still standing tells whoever they
  meet face to face (`hearsWords`) and walks to the watch on their own feet; one of the watch
  knows what happened to them. Lyra seeing the stranger carry a body knows; her news goes by
  meeting and the alarm rises when she reaches the watch. A body found is known to its finder
  at once, to everyone else as the `found_dead` news reaches them (`knowsDead(id, who)`,
  `Grief.mournAs`), or with the bell and the chapel within the hour (`knownDead` waits on
  `rec.newsWaits`). The watch's case opens when the news reaches the watch (`rec.caseWaits`),
  with the finder's clues. Found by the watch itself, or a killing seen and told: everyone's
  at once.

### 35.2 Finishers (`src/murder/finishers.js`)

- `registerFinisher({ id, label, score(build, game), duration, draw(ctx, sx, sy, k, scene),
  mark(ctx, sx, sy) })`; `unregisterFinisher`, `finishers()`, `chooseFinisher(game)` (the
  highest score). Built in: `sword`, `magic`, `hybrid`. A future bow or class registers its
  own.
- `buildOf(game) -> { melee, magic, ranged, kind, why }` blends the attribute points (might
  vs weave and focus x0.6; free points too), the blade in hand, the recent blows by kind
  (the player's melee vs weave hits in the last 120 s, `trackDamage`) and the slotted
  weaves; `hybrid` when the two are within 0.16.
- `murder.strike` kills at the strike (witnesses and the record unchanged) and
  `playFinisher` lays the scene over the next second (an fx entity: hit-stop, a slowed beat
  on a real-time clock, shake; a slash across the neck, a bolt in the slotted weave's
  palette, or both; a tap or key skips). `rec.finisher` (saved) leaves a stylised mark on
  the ground where they fell (`drawFinisherMark`: a clean line and dark drops, or a scorch).
- Settings → Game → Your journey → **Finishers**: `full` (default) | `brief` | `off` (the
  same outcome, no scene); reduce motion plays `brief`. Bus: `finisher { id, victim, mode }`.

### 35.3 The village fights back; a known killer is hunted

- **Defenders** (`src/entities/defenders.js`): the watch, Hess, and Bram, Tobias, Garrick,
  Sabeth and Tilly (`DEFENDER_COMBAT`: stats and a tool, read in place of a missing
  `profile.combat`; no profile is edited), aged 17–65 (`lifeStage` adult), on their feet,
  not terrified (`murder.fearOf`). `isDefender(game, npc)`, `defendsAgainst(kind)` (assault,
  knockout, murder; never theft or an accident), `DEFENDER_LINES`.
- A defender fights only someone they KNOW did it: one who SAW the blow (`npc.onCrime`,
  `sawBlow`), or knows who from a call (`helpRole`'s attacker is only ever a known one: seen,
  come and seen, or told). A cry only heard brings them to `look`. Combat lets them strike
  through Hess's 'provoked' rule (`npc.provoke(target, { known })`), let go when the fight
  ends. A child near is shielded first. Defenders take on a beast that comes into the
  village (danger <= 1).
- **Per knower.** `combat.knowsCrime(knower, actor)`: a guard is hostile to the stranger only
  if he knows (`npc.knowsWanted`); `player.crime` is the watch's record, not everyone's
  knowledge. survival: the 1400 px reach, the arrest role, the cell and a patrol's arrest
  only for a guard who knows (`rescue.knowsWantedFallen`); the rest come to help as for
  anyone. `lethal_attack` counts as crime news.
- A carer who only heard holds back (at the door, or ~120 px off) while the unknown culprit
  is still at the victim's side, until they see who (`npc.heardRisk`, `holdBack`).
- **The hunt** (`src/murder/hunt.js`, `murder.hunt`, saved): on the bell a posse (the watch,
  Hess, the defenders who saw it) goes to where the killer was LAST SEEN: a posse member's
  own eyes at once; anyone else who knows and sees the stranger tells the posse when they
  meet (64 px, `hearsWords`). `murder.entryFor` sends each posse member to the spot (spread
  out); `murder.chaseOf(npc, target)` lifts their leash (`CHASE { far: 420, leash: 2400 }`);
  losing the stranger marks a new last-seen (`lostSight`). Two hours with nothing new: cold;
  no longer wanted: over. "Run" from an arrest starts the chase. Bus: `hunt_started`,
  `hunt_over`.

### 35.4 Loot, theft if seen, and where goods came from

- **Search.** A body offers "Search or lift" (`src/ui/body_view.js`: two 48 px buttons, a
  44 px close; headless games lift). `murder.search(v, actor)` opens the chest panel on their
  pockets (`src/murder/loot.js`); what they carried (`src/murder/carry_data.js`: a purse,
  tools, Rowan's footlocker key, Lyra's trunk key) is rolled once at the death into their own
  inventory, so the save keeps it. Lyra's is "Lyra's pack".
- **Theft only if seen** (D10; `containers.js theftIfSeen`): every hand in a body's pockets
  or an owned chest writes the provenance ledger (`how: 'body' | 'chest' | 'forced'`,
  `seenBy`); seen, one `crime { kind: 'theft', witnesses, dead, owner }` per object per day
  (`npc.onTheft`: an opinion drop, a shout, no fight, not a blow of the day; village
  `'stole'` or `'robbed_the_dead'`; Lyra's `stole` deed only if she is among the witnesses
  or sees the stranger), and from a body a `'searched'` clue (`WEIGHTS.searched` 0.45).
  Unseen: no crime, no toast; the owner who next sees their chest is uneasy
  (`ownersNotice`, `goods_missing`). Forcing a lock is a sound (`hears`: uneasy, never who).
- **A blow on a locked chest** (`game.chestBlow`, from magic.hitProps and the player's
  swing): no blow forces the iron hasp (round 15, §40.9, in place of D10's heavy blow); each
  says "Iron-bound: no blow, blade or weave breaks the hasp. A pickaxe would…". Contents
  never move.
- **`game.provenance`** (the base): `add`, `take` (first in, first out), `of`, `qtyOf`,
  `all`, `settle`; the shop calls `take()` before removing an item.

### 35.5 Lock-on (`src/core/lock_on.js`, `game.lock`)

- `{ target, set, clear, cycle(dir), valid, pickAt, nearestInFront, press(at), aimTarget(range),
  update }`. Valid: alive or downed, not hidden, within 240 px of the player, reachable
  (`canReach`), never whoever walks with you by default. Besides actors, the training dummy
  (`isTargetProp`, round 15, §40.11). It re-targets the next foe when the
  lock dies, and lets go on distance or a wall. Bus `lock_changed`.
- Controls: the middle button locks what is under the cursor (an empty spot lets go; no
  autoscroll), G the nearest in front (or lets go), R3 on a pad; while locked the wheel
  cycles the lock (`input.takeLockWheel`; Q and R still pick slots). Phone: hold the sword
  button still 0.45 s to lock or let go; swipe across it to cycle. Never a tap on the world.
- `weaving.aimFor` aims at the lock for every source; the sword turns to it in reach;
  `murder.finishTarget` prefers a downed lock; soul reads `game.lock.target`. The reticle is
  `src/render/lock_layer.js` (an fx entity).
- A quick weave tap on a phone auto-aims only `TAP_REACH` (110 px).

### 35.6 Nothing hits through walls (V-16)

- `walls.BLOCKS_BLOW` (rubble): a hand-to-hand blow stops at it, an arrow flies over
  (`canReach(..., { melee: true })`, `blowTile`; `wallBetween` takes a tile test). Small
  actors measure from their own height.
- Boss blows and hazards (`bosses/kit.strike`) land only with no wall between the shape's
  origin and the target. Creatures notice prey only with a sight line, keep a lost target
  4 s, and wind up only for a blow that can land.
- Stagger: a boss reels from a heavy blow, then is proof against another for 3.5 s; a
  mission leader ("Scarred") takes 0.55 of every stun (`ccResist`).

### 35.7 The village under the stranger's hand (`src/world/occupation.js`, `game.occupation`)

- `burned(locId)`, `claimed(locId)`, `emptied()`, `canClaim`, `claim`, `shopClosed(npcId)`,
  `fireAt(x, y, r, blow)`, `placeName(id, name)` ("Hearthvale (yours)"), `entryFor`. Saved as
  plugin `occupation`.
- A fire weave's blow on a store or home sets it alight: smoke for a day, a blackened roof
  (`ScorchLayer`), its shop closed (`murder.refusesTrade`). Arson is a crime only if seen
  (`'arson'`, no fight; `'burned_store'` news).
- A house whose household is dead or gone can be claimed: its chests and beds are the
  player's. When nobody grown is left, the bell rings once, every house is claimed and
  `village_emptied` fires (society's villain ending reads `emptied()`).
- Children: a child who sees a stranger they know to be a killer hides at home; once every
  grown person of their household is dead, kin (Tansy) or a carter from Saltmere (Pip) takes
  them the next morning (`markGone` cause `'taken_away'`), unharmed; their missions pass on.
  Bus: `child_hides`, `child_taken_away`, `store_burned`, `house_claimed`.

## 36. Society (workstream society; the author: "should they forgive me?")

Everything registers through `src/core/plugins/society.js` (plugin objects: reputation,
villain, aging, trade; installers: `installVillainHooks`, `installAging`). Nobody's profile is
edited: tastes, wares, stock and the tempter live in their own tables.

### 36.0 Days (`src/core/time.js`)

A night slept through midnight is a new day like any other: `clock.skipTo(hour)` and
`clock.skipDays(n)` go through one `advance(hours)` that emits `new_day { day, skipped: true }`
once per midnight crossed, before `time_skip`. So the village's morning, the quests, Lyra's
day plan, the murder's morning (Hess walks the woods), old age and the shops' restock all
hear a slept night exactly once (round 14b leftover).

### 36.1 Reputation (`src/society/reputation.js`, `game.reputation`)

Derived from the truth, never a stored score: the murder records, the rumours' `heardBy`,
the provenance ledger's `seenBy`, the trial's caught lies, and a short list of oaths.
- `counts({ knownTo })` → `{ killedKnown, killedSecret, proven, unkindledKnown, thefts, lies,
  oathsBroken, oathsKept, rescues }` as that person knows them (no `knownTo`: as anyone does).
- `knows(rec, id)` / `knowsDeed(m, rec, id)`: they saw it (`knowsKiller`), the bell rang, the
  Moot's verdict (its heads, and whoever heard its `convicted` news), Lyra's own belief, or
  soul's `rec.knownBy` for a linked Unkindling.
- `knownAsKilling(m, rec)`: a blade's death is a killing once seen or found; an Unkindling
  (`cause 'unkindled'`) only once seen (`known 'witnessed'`), linked (`rec.linked` /
  `rec.knownKilling`, bus `killing_known { id }`) or proven. Deaths nobody did
  (`rec.natural`) are never deeds.
- `titles({ knownTo })` → `[{ id, title, bad, why }]`: the Butcher of Hearthvale (3 known
  killings), a killer (1–2), the Unkindler, Oathbreaker (a broken oath: betraying the
  tempter), a thief (2 seen), a liar (2 caught), the one who carries the fallen (3 rescues,
  no killings), the one who kept the ward (the hero ending) — and any title they have HEARD
  (rumour kinds `title_*`, by meeting).
- `look()` (on deaths, verdicts, rumours, each morning): a title newly known goes out as a
  rumour with `heardBy` = those who know (`title_known { id, title, knownBy }`); the first day
  anyone knew it starts the road's clock: `roadWord()` after `ROAD_DELAY_DAYS` (2), and a
  carter's line at the road's places (`enter_location` at the fork, the Long Mile…;
  `road_word`).
- `briefLine(id)` (≤ 220 chars) for prompts; talk's `sayBrief` reads `titles({ knownTo })`.
- Listens to `villager_killed`, never `villager_died`. Saved: oaths, heroes, when titles were
  first known; the rest is rebuilt on load.

### 36.2 The shop (`src/world/trade.js`, `game.trade`; UI `src/ui/dialog.js` renderShop)

- Merchants: Garrick (anything of worth, ~0.45), Bram (weapons, armour, boots, ore, ~0.55),
  Mira (potions, herbs, moonpetal, slime, bat wing, 0.6), Elda (food, 0.5); `TASTES`, and a
  profile's own `shop.buys` overrides. `shopOf(game, npc)` merges a profile's wares with
  `WARES` (Bram's gear, Mira's potions and tonics, Elda's soups). `isMerchant(npc)` gives the
  Trade option (Mira has it now).
- `priceFor(game, npc, id, 'buy'|'sell', { haggled, markup })`: by mood (opinion and
  familiarity bands), a won haggle (a tenth), a blood price. Never a loop: anyone pays at most
  `SELL_CAP` of the least anyone asks after every discount.
- One stock: `DAILY` per merchant; where the village's errand stock names the item it is the
  same stock (`villageLife.stock`); sold out is said; the morning restocks and tops up purses
  (`PURSE`); selling adds to their stock and is paid from their purse.
- `haggle(npc)`: once a day each, by nature (Garrick welcomes it, Wenna never) and mood.
- Stolen goods: a sale reads `game.provenance` (`stolenOf`), and `take()`s the entries it
  sells before the pack loses the item (§35.4). The owner, kin or someone who cares, or a
  unique piece may know it (seeded): refused in their words, colder, a `stole` rumour
  (`theft_recognized`). A fond Garrick, or Garrick after the Butcher, fences what is not his
  at half ("I don't ask").
- One graded refusal (`stance(game, npc)` → `{ refuse, markup, fence, why }`, read by
  `npc_dialogue.refusesTrade` and `grief.refusesTrade`): kin of someone they know you killed
  never; anyone who knows, not for `FRESH_DAYS` (3); then a blood price (+25% a death, at most
  double); after the Butcher, nobody but Garrick's fence; a case they believe of about one of
  theirs. A refusal is always their line; Trade stays on the list.
- UI: n left / sold out, price against worth, buy steppers, Sell 1 / All, the stolen mark, a
  mood and discount badge, Haggle, an inline "Sure?" before selling gear, a rare piece or your
  last one, a tap on a row for what it is; 44 px on touch; one pane at a time on a phone.

### 36.3 Ages and deaths nobody did (`src/world/calendar.js`, `src/world/aging.js`, `src/art/age_look.js`)

- `murder.die(v, { cause })` (the base, D13): the record and body of a killing with none of
  its consequences. Found (`found()`), a death of age is owned by aging's `onFound` handler:
  the finder's own words ("In his sleep"), no case, no blade, no Moot (`grief.onFound` skips
  the Moot for `rec.natural`), "Died of old age" on the epitaph, Lyra's grief without
  suspicion (her prompt says "died of old age", never murdered).
- The calendar: day 1 early autumn; four seasons, each early, mid and late (`season()`,
  `seasonName()`); `dateLabel()` ("Day 1, early autumn, year 1"); `briefLine(id)` (the date,
  their age, a birthday; ≤ 200 chars). Settings → Game → The years: `yearDays` (12 / 24 / 48 /
  96; ages kept by anchors when it changes; an old save reads at twelve) and `oldAge`.
  Lyra's birthday is at midsummer; the dead stop aging and get no birthday; the stranger's
  age is Petra's reckoning (25 at a new game; the waking morning is the birthday). A
  birthday: `birthday { id, name, age, day, adult? }`, a toast ("Tansy is sixteen today:
  grown, to the village."), a `birthday` rumour for kin, a word of their own when you are
  near, Lyra's notice (`mind.noticeText`).
- `isMinor` follows the calendar, so a child grows into an adult the game treats as one;
  `text.isChild`, Lyra's `protectWorth`, the errands' `CHILDREN` and `toneFor` go by age.
- Looks: `ageLook(appearance, age, baseAge)`: greying from 50, grey 65, silver 80; lines from
  50; stooped 75, bent 85; child → teen at 13 → grown at 16. Painted lazily once per stage
  (`id~key`), `spriteKey` set on load and birthdays; portraits follow it. A grown child gets a
  grown body (health and pace).
- Old age (`game.aging`): a seeded daily chance from 77 (`chanceOf`), never in the first year,
  never a child, never Hobb, Wenna or Petra while the Maren thread is open, off by setting;
  a failing day abed at home (Mira and Aveline visit: `entryFor`), death in the small hours
  through `murder.die(v, { cause: 'age' })`, found by kin in the morning.

### 36.4 The villain path (`src/story/villain.js`, `src/story/tempter_data.js`)

- The tempter, Isembard (LORE §9.11): a visitor NPC (`profile.visitor`, a `Tempter` subclass
  with his own dialogue), at night outside the ruins gate once a boss has fallen or a killing
  of the stranger's is known; a cold blue lamp; gone at dawn. Talkable like anyone: the chat
  reaches him (`village.playerSays` is wrapped for him alone), his words are heard and kept
  first; online his persona rules (`TEMPTER_RULES`, `profile.mind`), offline his lines.
- The offer: the village's grown souls (never the children) for gravelight. The game decides
  a pact or a refusal before anyone words it (dialogue options, or clear words in the chat:
  "teach me after", "teach me now", "no").
- `seal('before'|'after')` → `pact_sealed { gifts, pact }`: before gives the dark essence,
  bloodprice and the Unkindling now (a debt); after lends the Unkindling now and pays the rest
  (`pact_paid`: every weave) when the village is empty. `hasPact()`: sealed and not broken.
  Soul listens and calls `game.unkindle.learn()` (§37.4).
- Kills: from `villager_killed` with `by 'player'` only, counted once known as killings
  (`knownAsKilling`); never `villager_died`. `livingAdults()` (adults, alive, not fled, and a
  blow could take them); `emptied()` reads `game.occupation.emptied()` when blood provides it.
- Endings: **villain** (pact kept, village empty): the last flame goes out, the ward lets go,
  the ruins wake; a scene, his wages; the life closes (`save.closeLife`, an end page in the
  memorial's shape; `life_closed { ending: 'villain' }`). **Hero**: warn the watch, Reeve,
  chapel or huntress (`murder:villain:warn`, carried by the murder's dialog hook), fight him
  (struck, he turns: `FACTION.UNDEAD`, leash at the gate); downed, he comes apart into blue
  light: the ward holds, the save continues, a hero's name; beating him after a pact, or
  warning after it, is Oathbreaker (`reputation.oath('tempter')`, `pact_broken`).
- Saved in `plugins.villain`; he is never saved as a villager (`serialize()` → null).
- **The dark path you can leave** (the round 14b follow-up, plan §13c): end the pact any
  time, go back at a higher price, his single asks one at a time, what is done stays done.
  Contracts in §38.7.

### 36.5 The trial (`src/murder/defence.js`, `src/murder/jury.js`, `grief.trial`; UI `murder_view.js`)

- The watch's account, then `MurderView.defence({ about, chair })` → `{ text, quick }`: a
  field (with dictation) and three chips (I did it / It was not me / Say nothing); closing it
  is a silent plea; the tap that skipped the scene cannot send it.
- `parseDefence(text)` → claims (alibi with its place, not there, never met, self-defence,
  accident, blame, character, mercy, confess, deny); `checkClaim(m, rec, claim)` →
  `{ lie, knownBy, proof }` from the record (who, where, when, provoked), the sightings near
  the hour, the eyes that saw it, the one blamed; an unknown place is unverifiable; what the
  watch said aloud to the Moot is known to the whole room (`checkDefence(…, { room, spokenBy })`).
- `jurorsOf` (the chair and the living heads, at most 7); `jurorBrief` holds only that juror's
  knowledge (what they saw, what the watch said to the room, the rumours they heard, their
  opinion and familiarity, their care for the dead, fear, the day's unease (`npc.uneasy`),
  the other deaths they know of, and the claims they can catch); `deliberate`: one quick
  Claude call each, in parallel, one 25 s budget (`BUDGET_MS`), the rest `localJuror`
  (deterministic); a `caught` id counts only if that juror is in `knownBy`.
- "The Moot weighs it" (`MurderView.weighing`): each face fills in with a word and a vote;
  "Hear the verdict". `tally`: guilty + mercy against not proven, the chair breaks a tie;
  mercy outnumbering guilty is a lighter sentence (one day outside, a quarter of the coin, the
  flame left lit). Each juror's reason is spoken (`verdictFor`), then the chair's verdict.
- Caught lies: `lie_caught` in the record's answers, a `lied_about` rumour. The result
  `{ guilty, mercy, plea, suspicion, votes, claims, tally }` reaches `applyVerdict`, Lyra's
  `onVerdict` and `moot_verdict { …, mercy, votes }`.
- Saved: `case.trial { defence, quick, claims, votes, t, day, state, sentence }` and
  `trialPending.deliberating`: a reload re-runs it without the defence asked again and without
  Claude asked again (the votes already in are kept; the rest weigh it alone).
- `opts.plea` alone is the old arithmetic (`judge`), for the absent and for tests.

## 37. Soul (workstream soul; the author: "I kill him with no sound, with nothing… even if they find him, they will be shocked how is he dead")

The Unkindling (working name kept; LORE §2, "The Unkindling — the cold that takes"): a dark
spell from the tempter's pact that puts out a person's flame from the inside. Built by soul as
below: S20-1 to S20-5 (§37.1–§37.8) and §13b, S20-6 (replaced) to S20-11 (§37.9–§37.12: the
taken flame, the signs, the faithful who read them, known dark magic as dangerous and not
evil, beasts and bandits as prey).

### 37.1 `game.unkindle` (`src/magic/unkindle.js`, registered through `src/core/plugins/soul.js`)

- **The slot** (`src/core/plugins/soul.js`): `unkindlePlugin` (a plugin object: `game.unkindle`,
  stepped with the world, saved as `plugins.unkindle`) and `installSoul` (an installer run at
  the end of `buildWorld`: the village side, and in a browser the look and the controls).
  `installUnkindle(game, { fx, view })` does the same on any game (tests).
- **State, saved:** `learned`, `learnedFrom` (`'pact'`), `learnedDay`, `tally` (every unkindled
  death: the truth), `deaths [{ id, t, day, hour, seen }]`, `attempts [{ id, t, day, outcome:
  'broken' | 'resisted', knows, why }]`, `mark` (§37.9), `lastTakenDay`, and the village's
  `village` block (§37.8). A hold in progress is never saved: whoever was held is free on load.
  An old save has none of it: nothing learned.
- **The gift:** `learn(from)`, called on `pact_sealed` when its `gifts` include `'unkindle'` (or
  carry no list). Never otherwise. `available()`: learned, or a magic trial (Settings → Practice
  → "Try all magic", `magic.trial`), which lends it for **training dummies only**.
- **Targets:** `kindOf(e)` → `'person'` (a villager, Lyra, whoever walks with you, any actor with
  a profile), `'tempter'`, `'boss'`, `'undead'`, `'bandit'`, `'beast'` (a hostile one),
  `'harmless'` (a hen, the cat, a deer), `'dummy'`, `'self'`. `check(e)` → null or `{ reason,
  line }`: `'child'` (`isMinor`: "No. Not a child."), `'self'`, `'wall'` (`walls.canReach`),
  `'far'` (`REACH` 26 px: close enough to touch; a boss at its edge), `'undead'` ("Nothing in
  there to take."; bats too, what gravelight wears), `'harmless'` ("Not a harmless thing."),
  `'dead'`, `'carried'`, `'dummy'` (a trial lends it for straw only). Hostile beasts and bandits
  may be taken: §37.12. `targetInReach()` → `{ target, refusal }`: `game.lock.target`
  first (blood, feature-detected), else the nearest in front within touch.
- **Strength** (round 15, §40.3: a contest of who they are): `powerOf(P)` (your level most;
  the weave in you, `resist`, max health and the sword arm on a log, so piled points buy
  less and less; times how whole you are now, times coldfire's `powerMul()`) against
  `strengthOf(e)` (the body a little; the watch +14 and its captain +12 more, the hunt +24, a
  will in their traits +3 each to 9, faith (the chapel's keeper +20, the songkeeper +4),
  Lyra's weave and level; times how whole they are; asleep ×0.6, downed ×0.45). The odds:
  `chanceOf(ratio)` = 1 / (1 + (r / 0.85)^4), none at 1.6 or more; `verdict(e)` carries
  `chance` and `words` (sure, likely, even, unlikely, barely, too strong) and `odds(e)` gives
  them to the hint before you start ("Hold F · Rowan · even, 50%"; the dark hand "Rowan 50%");
  `begin` rolls them, and a soul the roll goes against breaks free somewhere past `KNOW_AT`
  of the pull, and knows (the resisted path). `verdict(e)` → `{ ratio, kind, dur, peak,
  struggle, chance, words }`:
  `'easy'` (a chance of 85% or more: a 2.5–3.5 s pull), `'close'` (less: 3.5–5 s, harder
  jerks that win back ground, more time to be broken, and it may break free), `'resists'`
  (≥ 1.6, and anyone `murder.canKill` refuses: it comes only so far, then snaps back). A boss
  and the tempter always shrug it off at once, whatever the build, never held (no stun to
  chain; round 15: a boss was taken by "a hand much stronger" until then). A pull's length is
  divided by coldfire's `1 + 0.4·bar` (§37.9). At level 1 Elda and Bram are easy, Wys awake
  is close (asleep, better odds), Hess and Rowan break free; at level 15 Rowan is even, Hess
  and Aveline likely, most of the village sure; a hurt stranger is weaker.
- **The hold:** `begin(target?)` → `{ ok, reason, line }`, `release(why)`, `channel` (read by the
  look and the controls), `update(dt)`. While it lasts the target is **held and silent**:
  `silence(game, e, 0.6)` refreshed each frame (loudness 0), `lockTime`/`rootTime`, no wind-up,
  no walking, facing you (a creature's own controller is set aside while it is held and given
  back after: `HELD`). **The hold plants you** (the author: "I can move while I'm doing spells;
  it should stop me"): from the first pull to the last of it drawn into your hand you stand
  (`lockTime` refreshed, your velocity zeroed), turned to the one you hold with a raised hand
  (`P.castPose`); the stick or the keys do not walk you. A roll (the dodge) is the way out: it
  breaks the hold and you roll. (§14, the general rule for every weave, is the follow-up
  stage's; this is the Unkindling's channel under it, `castMoveMul 0` in effect.) Phases:
  `pull` (k 0→1, with jerks), `tear` (0.22 s), `sag` (0.55 s: the kill falls at its end),
  `drawn` (0.45 s), or `snap` (0.4 s, a stronger soul) or `slip` (0.32 s, a broken hold). It
  breaks on: a hit on you (`damage` with an amount), you down, the target gone, carried or moved
  more than `HOLD_SLIP` (10 px) from where it was held, out of reach (`REACH + 14`), a wall
  between, a panel opened, a roll, or letting go. A hold broken past `KNOW_AT` (15% of the pull) is felt:
  they know what you tried (§37.8); before it, only a chill. `COOLDOWN` 2.5 s between holds.
- **The death:** at the end of the sag, `murder.kill(v, player, { cause: 'unkindled', silent:
  true, unmarked: true })` (no record, no death: the soul goes back). `tally++`, `deaths`, and
  coldfire takes it (§37.9). Prey (a beast, a bandit) dies as creatures die (`combat.kill`: the
  `death` event, drops and XP; its clash and spray muted; `unmarked`), `prey[kind]++`; a boss
  taken plays out its own defeat (`beginDefeat`). Neither is a murder record (§37.12).
- **Bus out:** `unkindle_learned`, `unkindle_begin { id, kind }`, `unkindle_end { id, outcome:
  'taken' | 'resisted' | 'broken' }`, `unkindled { id, seen }`, `unkindle_resisted { id, kind }`
  (the tempter's amusement: society may listen), `unkindle_attempt { id, knows, outcome }`,
  `killing_known { id, cause, knownBy }` (§37.8); `unkindled` carries `kind` ('person',
  'beast', 'bandit', 'boss'); coldfire emits `coldfire { bar, add, kind, mark }`; the faithful
  `dark_asking { id, phase }`, `dark_verdict { id, verdict, caught, killer }`, `dark_rite`.
- **`briefLine(id)`** (≤ 220 chars, feature-detected by talk's `sayBrief` and Lyra's prompt):
  only what that person saw, was told or can feel: during the faithful's asking, her knowledge
  and the verdict only (§37.11); else what they know of the deaths (§37.8), then the signs as
  they perceived them or the dark magic they know of (§37.11).

### 37.2 Silent and unmarked killings (the base)

- `murder.kill(v, { cause: 'unkindled', silent: true, unmarked: true })`.
- **silent**: no cry, no call for help, no scream. `src/ai/hearing.js` `silence(game, e,
  seconds)` (Infinity: for good), `isSilenced(game, e)`, `voiceOf(game, e, loud)` (0 while
  silenced). The channel holds its target with `silence(game, v, seconds)`; a silent killing
  silences the victim for good (restored from the save). Routed through it: `npc.say` (no word
  at all), `npc.callForHelp` (no `call_for_help` event), the accident yelp, `npc.onCrime`'s
  blow (loudness 0), `npc.onCallForHelp` (a cry at loudness 0), `npc.knowsWho` (no words from
  the hurt), the village's alarm for Lyra (`installVillageHooks`), `murder.heardBy` (false),
  and a fallen victim's telling (`murder.tick`). So `hears()` hears nothing a tile away
  behind nothing. **Eyes are not ears**: a witness who SEES it is a witness (the sight rule;
  `witnessesOf` is untouched), and `seenMurder` runs for them as for any killing seen (their
  own scream carries by the hearing rule). Lyra's own cry lives in talk's autonomy
  (`autonomy.callForHelp`): talk adds the same guard there (return at once while
  `isSilenced(game, lyra)`); until then her cry is already heard by nobody, since every
  listener hears it at `voiceOf(…)` 0.
- **unmarked**: no blood, smear or wound on the body. The record keeps it (saved); `layBody`
  sets `v.unmarked`; the blood trail under the body is cleared (`trail.clearNear`);
  `drawBody` draws a dried stain under a marked killing and none under an unmarked one or a
  natural death; any finisher or wound art reads `rec.unmarked`.

### 37.3 Who owns a discovery (`murder.onFound(handler)` → `off()`)

`handler(rec, ctx)`, `ctx = { finder, finderEntity, body, place, witnessed, lake, cause,
murder, defaults }`. When a body is found, handlers run in order; the first that returns
true owns it and takes over the discovery lines (the finder's cry, the event note, the
toast), the case and Lyra's learning; `ctx.defaults` (`cry`, `note`, `openCase`, `lyra`,
`toast`, `grief`) lets it reuse any of them. Either way the record is marked found, the
village life's news of the body runs (`onBodyFound`: the `found_dead` rumour, by meeting),
`body_found { id, finder, place, murder, cause, owned }` goes out, and grief, the funeral and
the Moot follow. A handler that declines (or throws) leaves the default; with no handler,
`found()` is unchanged. A finder's cry is their own voice (the hearing rule); Lyra learns as
§29.4 says unless the owner says otherwise.

### 37.4 The pact

Society emits `bus 'pact_sealed' { gifts }` and exposes `game.villain?.hasPact?.()`; soul listens
and calls `game.unkindle.learn('pact')`. "Before" or "after", the Unkindling comes with the pact.
A failed hold emits `unkindle_resisted`; a resisting tempter is only amused ("Ha. Not me, little
flame. Never me.").

### 37.5 Sound and sight in the Unkindling (Version 11's hearing rule)

- **Loudness 0.** The held one makes no sound for any ear (`hearing.js`: `silence` → `voiceOf` 0
  for `say`, `callForHelp`, a blow's cry, a scream); `murder.kill`'s `silent` keeps them so. A
  sleeper a tile away, who would hear any scream from there, sleeps on. The spell's own sound is
  the player's alone: `audio.play` with no position and no bus event (§37.7).
- **Seen, by the sight rule only.** Who saw it is `murder.kill`'s `witnessesOf` at the moment of
  death; who saw a failed hold is `sight.js` `watchersOf` from the victim and from you. Never a
  bare distance.
- **Unseen:** a mysterious death (no suspect, no wanted, no alarm, no case), found through
  `onFound` (§37.8). It counts for the tempter and reputation only once known as a killing
  (`rec.linked`, `rec.knownKilling`, `rec.knownBy`, `killing_known`).
- **Seen:** the witness saw the soul pulled out: their own words over the generic alarm, the
  `'unkindled_seen'` rumour (by meeting), and every earlier death is linked by whoever has it.
- **Breaking free:** the victim KNOWS; they fight (the watch, Hess, anyone with combat) or run
  for the watch; their account (`'unkindle_attempt'`) travels by meeting; the attack is a crime by
  sight or by their telling (`combat.assault` when talk's wrapper is there, else the same steps).

### 37.6 How it looks (`src/render/unkindle_fx.js`)

- **The soul** is a pixelfx effect (`'unkindle'`, layer `top`, defined on the host at install): a
  pale, cold-blue, dithered translucent copy of the target's own sprite frame (`actorOf`: the
  pose they stand in), each pixel a step of a cold ramp by its own brightness, the rim palest. It
  rises out of the body and leans toward the raised hand, the crown leading, the legs thinning to
  a tail still held in the body, swelling a little, smeared behind, shivering. Thin wisps run
  from crown, chest, both sides and waist of the body to the soul: slack while it is drawn, taut
  and bright when it **jerks back** (the channel's `jerk`); the body's rim flares as it does.
  The body darkens as its light goes out. At the tear the wisps snap and curl back; the soul
  flares paler, then **gutters like a snuffed candle** (shrinking, flickering, its top leaning
  and licking, shedding smoke) and is **drawn into the hand**, which gathers cold light, flares
  and goes out. A stronger soul **snaps back** with a cold ring at the chest.
- **The body** (a draw wrapper on the target for the hold only): trembles and rises onto its toes,
  jolts at the tear, **sags at the knees** (squashed, sideways from you) until the death lays it
  down (`murder.layBody`: lying, unmarked, no blood). A stronger one staggers back (knocked).
- **Nearby** (wrappers on the renderer's last pass and on the lighting's composite): the colours
  drain and go cold round the two of them (one 'color' blend and one cold multiply of a ring
  texture painted once; the two of them and the soul keep their colours), deepest at the tear;
  every lamp, window and hearth within 200 px gutters and sputters (this frame's `_seen` share
  only, never a light itself), and dips at the tear; the household's flame on the chapel altar
  gutters at the moment of death (`gutterAltar`).
- **Reduce motion:** the still version: no shiver, jerk, flicker or ring; the soul eases out and
  back; the drain is gentler and steady; the host draws it smaller with half the glow and no
  white pixels.
- **Cost:** one 88×88 effect painted at 30 fps under the host's paint budget (about 1 ms a frame
  at 4× CPU), two stretched blits, one pass over the frame's lights. `scripts/soul_check.mjs`
  measures the throttled phone holding it.

### 37.7 Controls and sound (`src/ui/unkindle_view.js`, `src/styles/soul.css`)

- **Desktop:** hold **F** (no other binding uses it; letting go before the tear lets it slip back).
  A small dark hint above the use prompt ("F Hold Bram") while someone it may take is in reach;
  pressing F at a child, a wall or the undead says why in a toast ("No. Not a child.").
- **Phone:** a dark hand in the right-thumb cluster (appended to `touch.anchor`, placed by the
  cluster's own geometry left of the dodge, mirrored for a left hand, at least 44 px, named for
  the target), only while the spell is known and someone it may take is in reach; held, it holds
  the spell; lifted, it lets go. It hides with the touch layer under any panel.
- **No pad binding this round** (seam: a free pad button, L3, would be blood's `input.js`).
- **Sound:** recipes added to `SFX` (`unkindle_drone`, `_jerk`, `_tear`, `_gutter`, `_snap`):
  a faint cold drone with a slow beat while it is held, a catch at each jerk, a breath drawn in
  at the tear, a snuffed wick as it gutters, a thump when it snaps back. Played with no position:
  only the player hears them, and nothing in the world does.

### 37.8 What the village comes to know (`src/murder/unkindled.js`, `game.unkindle.village`)

- **The discovery** (`murder.onFound`, cause `'unkindled'`). Unseen: `rec.mystery`; no case, no
  wanted, no alarm; the finder is shocked in their own voice ("…No mark on him. Not a scratch.
  And he is cold as stone."); the note and the toast say no mark, no blood, cold as stone (never
  a blade); Lyra learns as anyone does (`defaults.lyra`); within the hour **Mira** looks him over
  ("No mark on him. Cold as stone… like the hollow wind took him, but there's been no wind.");
  grief and a funeral as for any death. Seen: the case opens with the witness's word, as a murder.
- **The flame's hour.** At the death `rec.flame = { hour, day, house }` ("the Ironhand flame",
  "Aveline's flame"); the first time **Aveline** is awake in the chapel after it she finds it
  guttered and knows the hour (an event), and once the body is found she says it ("The Ironhand
  flame guttered just before midnight. That is when he went.").
- **The pattern** (`fearLevel()`: unkindled bodies found). At **2**: the `'hollow'` rumour (by
  meeting), "doors barred after dark": a wrapper on `villageLife.entryFor` sends the grown home
  after 20:30 (`'rest'` at home), and the watch walks the night (Rowan to midnight, Wys after);
  barks in their own voices near you, offline. At **3**: the Moot meets afraid (an event); the
  briefs say so.
- **Linking.** Knowers (`knowers`, saved) are those who saw an Unkindling (`rec.seen`), who heard
  a witness's account (`'unkindled_seen'` rumour's `heardBy`) or a failed attempt's
  (`'unkindle_attempt'`), and its victim. A knower links every unkindled death they know of
  (found, or seen) to the stranger: `rec.knownBy`, `rec.linked`, `rec.knownKilling` (society's
  reputation and the tempter read them; `killing_known` once per record); a found mystery's case
  reopens with the count (`rec.answers` gains `'linked'`, weight 0.85). Lyra, a knower, keeps it in
  her memory and her belief.
- **Horror.** Lyra seeing it: her own words (her mind's `horrorLine` if talk or party give one,
  else ours), a memory, fear. Whoever walks with you (`party.holder`): `party.horrorLine` or
  `village.horrorLine` if given, else ours. Lines never threaten the player.
- **A failed attempt:** `attempted(e, { knows })`: unknown, a chill; known: the crime, the
  rumour, opinion −45, their words ("Your hand— you were pulling me OUT of myself!"), and they
  fight or flee for the watch.
- **`briefLine(id)`**: a knower: "You SAW the stranger draw Wys's life out…", or "heard it from
  one who saw…", with the names of the dead they now attribute; a victim who broke free: "you
  broke free. You know what they are."; otherwise, by the deaths they know of: one ("found dead
  with no mark… nobody can say what took him"), two ("whisper of the Hollow; you bar your door"),
  three ("The Moot is frightened"). Never "souls" unless they know it.

### 37.9 Coldfire, the taken flame (S20-6 as replaced, S20-7: `src/magic/coldfire.js`, `game.unkindle.coldfire`)

No health is lost: the price is that it shows (§37.10, §37.11). Two measures, saved in
`plugins.unkindle.coldfire`:
- **`bar`** 0–100, shown. Each soul adds `FILL[kind]` × its strength against a typical one
  (0.6–1.5): a person 36, a bandit 20, a beast 8, a boss 60; straw nothing. It **ebbs** 14 a day
  by the clock (sleep too): a full bar is gone in about a week. What it gives (`b` = bar/100):
  Sword and Weave power **+30%·b** through the one stat pipeline (`stats.addProvider('coldfire')`:
  `pct { atk, spellPower }`, label "Coldfire"; nothing in `magic.js` or `combat.js` changes;
  a full bar is strong, never a one-shot on a boss); the Unkindling pulls `1/(1 + 0.4·b)` as
  long; your power in its strength check × `(1 + 0.5·b)`.
- **`mark`**, hidden: what you have taken over time (+1 a person, +0.5 a bandit, +0.3 a beast,
  +1.5 a boss; at most 8). `settled` follows it up 0.5 a day (the signs come on over days) and
  down at once; after 5 days without taking the mark fades 0.1 a day (weeks). `tier()` from
  `settled`: **faint** ≥ 0.4, **clear** ≥ 1, **strong** ≥ 4 (three wolves and a bandit are
  clear after about two days; four people and more, strong). An older save's `mark` carries
  over, settled.
- `rite()` (Aveline's, §37.11): the bar emptied, the mark × 0.4.
- **On screen** (`src/ui/coldfire_view.js`, `src/styles/soul.css`): a thin cold-blue meter right
  under health in the HUD's player card, only once the first soul is taken, its text the boost
  now ("+19%"); it is a meter of the card, so it follows both phone orientations and the
  Interface size. The Character panel gets a **Coldfire** box after "Running now": the bar,
  "Sword and Weave +x%", how much faster the pull is, how fast it ebbs, the souls taken, and
  what shows on you now. Both are added on instances (the card's health meter, the character
  view's `render`), feature-detected.

### 37.10 The signs (S20-8: `src/render/soul_signs.js`, `game.unkindle.signs`)

By coldfire's tier: **faint** — breath that fogs at night (a warm one too), hands ice-cold (felt
only: §37.11); **clear** — flames and lamps lean away from you and gutter as you pass (warm
lights within 60 px, this frame's light only, nudged away and sputtering; a tongue of flame bent
from you drawn over the night's light), hens, the cat and the wild things shy (`creature.scare`,
within 46 px), frost in your footprints at night (a print each step, melting in 26 s);
**strong** — a pale cold glint in your eyes at night (on the sprite's own eyes), your shadow slow
to follow (a second shadow that lags), the wildflowers in a cup by your bed (Wayhouse) droop and
die. The world part runs anywhere (tests too: `shyAt`, `frostAt`, `leaningNear()` are what the
faithful see); the drawing installs only on a browser game: a `drawShadow` on the player (the
renderer's ground pass), and a wrapper on `lighting.composite` (the lean, then breath, eyes and
flame tongues over the light). Reduce motion: the still version (a steady haze, no sputter, no
lag: the shadow a fixed step behind). Cost: a few rects a frame and one pass over the lights.

### 37.11 The faithful read the signs; dangerous, not evil (S20-9, S20-10: `src/society/dark_suspicion.js`, `game.unkindle.suspicion`)

- **Perceiving.** Each grown person (never a child) builds their own `s` (0–100) only from what
  they see (`sight.js`: breath and the eyes within 3 tiles at night, the leaning flames, the hens
  shying, frost at night, the lagging shadow by day) or feel (a touch in an act, `*hugs*`,
  `*takes her hand*`, within 40 px; whoever tends you when you are helped up, `revived`). Each
  sign counts once an in-game hour. **Faith** weighs it: Aveline 1.6, anyone whose day has
  `'pray'` (Wenna, Bram) 1, the superstitious (Corran) 0.7, the ordinary 0.15 and capped at 40
  ("You're cold as a well stone. Are you ill?", their own barks). Aveline joins the household
  flames she found guttered (`rec.flame.known`) to the signs (+15 each). Worry travels **by
  meeting** (`village_talk`): only to the faithful and the teller's friends (bond tags). It falls
  3 a day, 12 once the signs are gone.
- **The asking.** At **60**, Aveline (else another of the faithful) comes **by day** (8–19),
  **in private** (no other grown eyes on you within 7 tiles, `watchersOf`; whoever walks with you
  may stay): a duty step walks her to you (`helpMove`), then she asks in her own words, built from
  what she saw ("I've seen it: the candles lean away from you when you come in… And the Ironhand
  flame guttered on the altar the hour Bram died… What are you carrying?"); the chat opens to her
  with the field open (`ui.talkTo`, else `chat.selectTarget`), her line in the thread. Gone if you
  walk off or after 2 minutes ("Another time, then."), again in 3 days.
- **The verdict, first.** `village.playerSays` is wrapped on the instance: the original hears and
  remembers your words first, as always; while her asking is open the game decides the verdict
  before any wording (`decideVerdict(knowledge, answer)`, pure): a confession (dark magic,
  souls, the beasts, the pact) → **knows**; a confession naming a dead person → knows, and it is
  murder (she becomes a knower; §37.8 links it). A denial, an excuse or an evasion against what
  she knows (`evidenceOf`: a faint sign 1, clear 2, strong 3, a guttered flame 3, being told 1):
  she knows of the dark magic already (saw or told) → **knows, caught**; evidence ≥ 9 → knows
  (undeniable); ≥ 6 → **doubted**; an illness against only the faint signs → **believed**;
  evidence ≤ 2 → believed; else doubted. Her brief during the reply (`askingBrief`) carries only
  her knowledge and the verdict, so one Claude call words it; offline her own lines.
- **What follows.** Believed: `s` −45 and quiet 4 days (a sign weighs 0.35). Doubted: `s` +10,
  opinion −2, quiet 2 days. Knows: **known dark magic** (`learnDark`): opinion −4 (caught in a
  lie −6 more, `s` +20), wary; she asks you to stop (`askedStop`) and Aveline offers the **rite**
  at the chapel flame: your choice, by saying so to her (at the chapel: `coldfire.rite()`, "Kneel
  with me…"; elsewhere: "At the chapel…"). Known dark magic is never a crime: no case, no wanted,
  no hunt, no grievance; reputation and the trial read only murder records.
- **Seen.** A beast or a bandit taken before someone's eyes (`watchersOf` from where it fell and
  from you): they saw dark magic (their own shaken words), the `'dark_magic'` rumour (valence
  −0.15, severity 0.3: by meeting, never a grievance), and whoever hears it knows (`told`).
  A PERSON unkindled before someone's eyes is murder (§37.8): the line holds in the game and
  in the briefs ("Dangerous, not evil" for dark magic; "They are a killer" for a killing).
- **Stopping and going on.** Once you have stopped (7 days without taking) and the signs have
  dropped below where they were when she asked, one who asked you to stop says so ("You're
  warmer. Thank you."). A soul taken after being asked: on their next sight of a sign, worry
  becomes fear (+20; "You didn't stop."); never a crime without a killing.
- **Lyra** perceives as anyone does (faith 0.5, her own memory of each sign); knowing your dark
  magic she keeps it, feels fear, trusts a little less (her relationships), and her brief says
  so: what she does about it (frightened, pleading, leaving if it goes on) is her own mind's.
- Saved in `plugins.unkindle.suspicion` (per person: `s`, `signs`, `told`, `dark`, `asked`,
  `askedStop`, `fear`, `flames`, `riteOffered`, `warmerSaid`); an asking in progress never is.

### 37.12 Prey that is not murder (S20-11)

Hostile beasts (`'beast'`: wolves, boars, slimes; anything not wildlife, not a pet) and bandits
(`'bandit'`) are held like a person (their controller set aside) and taken: smaller souls for
the bar, no murder record, no tally, no Hollow. Harmless things (`'harmless'`: hens, the cat,
deer, rabbits) are refused and never offered; skeletons and bats have nothing to take; a boss
or the tempter only by a hand much stronger (§37.1); training dummies only in practice. Never
a child, never the player, never through a wall.

### 37.13 Seams

- Read, feature-detected: `pact_sealed` / `villain.hasPact` / `villain.tempter` (society),
  `game.lock.target` (blood), `murder.kill` options, `onFound`, `canKill`, `isPerson` (base and
  blood), `combat.assault` (talk), `party.holder` / `party.horrorLine` (party),
  `lyra.mind.horrorLine` (talk), `magic.trial`.
- Wrapped at install, on instances (no file edited): `renderer.deathFx.draw` (the drain),
  `lighting.composite` (the guttering lamps), `villageLife.entryFor` (the night), a held
  target's `draw` (tremble and sag, restored after).
- Society reads `rec.linked`, `rec.knownKilling`, `rec.knownBy` and `killing_known` (its
  reputation and the tempter); talk reads `briefLine`.
- §13b, also on instances: `village.playerSays` (the touch and the verdict: the original runs
  first and unchanged, so every word is heard and remembered), `ui.character.render` (the
  Coldfire box), the HUD card's health meter (the bar after it), the player's `drawShadow`
  (the ground signs), `lighting.composite` again (the lean and the lit signs). A creature's
  `controller` while held. The stat pipeline's `addProvider('coldfire')`. Read: `village_talk`
  (worry by meeting), `revived` (who tends you), `npc.duty`/`helpMove` (the walk-up),
  `ui.talkTo` (talk) or `chat.selectTarget`, `creature.scare`, `murder.fearOf`.
- **For §13c (the dark path you can leave, the follow-up on society's files):** ending the pact
  touches nothing here: `game.unkindle.learned` stays true (you keep what you learned), the
  bar ebbs and the mark fades on their own, and the faithful's suspicion and known dark magic
  stay what people know. Society may listen to `coldfire`, `dark_verdict` and `dark_rite`.
- **For §14 (casting stops you, the follow-up, built: §38.6):** the Unkindling's hold plants
  the caster (lockTime each frame, velocity zeroed, a roll breaks it), the same rule as
  `castMoveMul 0` for every other channel; nothing in it needed to change.

## Polish (r14b)

Workstream polish takes the small things the checks left. As built:

- **The down countdown** (`src/ui/death_view.js`, `src/styles/polish.css`). The ring and its
  words sit on one solid panel (readable over pale crowns, snow, lamplight). While you are
  down the UI root carries `sv-down` (and `sv-lefty` when the stick is on the right). On an
  upright phone the countdown goes above the body under the top strip, so the floating
  stick's zone (the lower half) never holds it: just under the top cards however tall the
  price chips have grown them (`--sv-top`, measured by `place()`); the mission line makes
  way and the toasts come below it (`--sv-below`). Sideways it takes the half the stick does
  not. On a computer the weave bar steps aside while you are down, and the countdown is
  drawn at the Interface size (`ui._uiz`) as far as it fits between the body and the
  screen's foot (`place()`, four times a second); the ring's canvas follows the pixels it
  is shown at.
- **The ember-ring's marks** follow Interface size (CSS: the arrow and its words by `zoom`,
  the tag by its sizes). Turned toward the ring, the grown arrow reaches about 14 px × the
  size from its point, so `ember_ring_view.js hudClear()` keeps a gap from the mission line
  and the corner cards of `14 + 18 × (size − 1)` px (14 at size 1, as before).
- **The Last Stand's fire** (`src/render/death_fx.js`): each edge is one strip (scorched rim,
  glow, pixel flames in four frames) painted once per window size; a frame is four copies.
- **Snow under a warm light** (`src/render/lighting.js snowLight`): where `weather.localSnow`
  says the ground is snow (eased), a warm ambient is pulled toward a cool pale light of
  about its own brightness. Noon and night are unchanged.
- **The Leech preview** (`src/ui/weave_sandbox.js`): each draw of life is drawn in the
  Spellbook's sandbox as a stream of green motes from the dummy to the caster, a red wisp,
  and a glow as it lands.
- **Prices played** (§25, `scripts/price_sim.mjs`): overdraw's drought 20 s and not lifted by
  casting it again; emberblood's weaves cost 30% less while it burns. On a phone the price
  chips wrap to a second row.
- **Mending** (`src/world/broken.js peopleLiveAt`, the mend rule in `mendTick`): a broken prop
  is mended only where people live, the vale while anyone is still in it (and not once
  `game.occupation.emptied()`, when blood provides it). Elsewhere the debris stays and the
  mend is asked again a day later; a bush grows back anywhere.
- Not done here: the hearing rule's trees, props and second doorways. It was not cheap:
  the second doorway that matters is a partition's open gap (the Kettle's back rooms, out
  through the front door), and `worldgen.partition()` records no gap anywhere, so it needs
  worldgen to keep them and a two-leg search in `hears()`; trees and crates let sound round
  them in life, and making them muffle would change `hears()` (§33.2) under the four
  workstreams that build on it. Left for after the merge. Also not here: the 844×390 prompt
  over a speech bubble (bubbles.js belongs to party and talk).
- Its CSS is in `src/styles/polish.css`; `src/core/plugins/polish.js` stays empty (nothing
  here needs a plugin). Tests: `tests/polish.test.mjs`; the check: `scripts/polish_check.mjs`.

## 38. The round 14b merge: where the workstreams meet

The six workstreams (talk §33, party §34, blood §35, society §36, soul §37, polish) were
merged in that order onto `r14b/base`. Each kept its own hunks (plan §4). These are the
contracts that only exist once they are together, and how the merge holds them
(`tests/r14b_merge.test.mjs` checks each; `scripts/r14b_story.mjs` plays the author's list on
all three screens):

- **Cited memories** (talk → party): the chat emits `memories_shared {who: 'lyra', ids}`
  whenever a line of Lyra's carries memory chips (shown at once or attached later); party
  keeps them in `mind.shared`, which People shows. A left or gone Lyra confides nothing new.
- **Pair talk and the companion** (party → talk): `village.endTalk(e)` ends whatever chat
  by the well the new holder was in; `village.walksWithPlayer(e)` keeps the holder out of
  new pair talk and out of Lyra's chats while they walk with you.
- **The hunt in the afraid dialog** (blood → talk): `murder.isHunted()` (the posse is out,
  `hunt.active`) adds "Give yourself up" to anyone's afraid options.
- **The fallen village on the map** (blood → party): the map's place labels and title go
  through `occupation.placeName(id, name)`: "Hearthvale (yours)".
- **One refusal for every shop** (society, with blood and talk): `trade.stance(game, npc)`
  also refuses for a burned store (`occupation.shopClosed`, why `'burned'`, said in their
  words); `village.standing().refusesTrade` reads the same rule; a frightened merchant keeps
  Trade on the afraid list (answered in their fear).
- **A child who knows** (blood → society): `occupation.knowsKiller(child)` asks reputation's
  per-knower count (`reputation.counts({knownTo}).killedKnown`), not a guessed shape.
- **News before the funeral** (blood → society): a death of age found by kin is known to the
  village within the hour (blood's news by meeting, or the bell and the chapel); the funeral
  is planned then, still with no case and no Moot.
- **The pact and the Unkindling** (society → soul): checked together, not changed:
  `pact_sealed` teaches it; an unseen Unkindling counts for the tempter and the reputation
  only after `killing_known`.
- **Not built by anyone, left open**: a merchant companion's shop while they walk with you
  (party's open note). D3's forgiven first swing was built by verifier A (§38.8). Casting that plants you for every weave was built by the follow-up
  stage (§38.6), and the dark path you can leave too (§38.7).

### 38.6 Casting stops you (the follow-up stage, plan §14; the author: "I can move while I'm doing spells; it should stop me")

The rule is fixed; the numbers are what play tunes (`src/magic/balance.js`).
- **You stand to weave.** From the press of a weave (`magic.castStart`), and for as long as a
  charge builds or a beam pours, the caster's walk is `castMoveMul = CHARGE_MOVE = 0`
  (`magic._holdStill`, refreshed every frame of `_updateHolds`): no step and no drift
  (velocity zeroed). The move stick or WASD only turns you, and with it every aim that follows
  your facing (a tap's auto-aim, a key with the mouse away); with the stick at rest you face
  the weave's own aim (the mouse, a drag, the lock). The hands stay up while it gathers.
- **A cast plants you for the pose.** When a weave leaves the hands (`magic._emit`, once per
  cast: an echo or a volley a moment later turns the hands again but never re-plants), the
  caster is planted for `plantFor(plan, castSpeed)`: the shape's weight (`PLANT_SHAPE`: the
  Spark 0.24 s, strike 0.26, blast and throw 0.3, bind 0.32, summon, nova and wall 0.36, rain
  0.4; a dash 0, it moves you itself), +0.03 s for each price, +0.004 s per mana past 12, held
  in 0.24 to 0.4 s, then divided by cast speed (never under 0.16 s). The player plants through
  `Player.castPlant(s)` (`castPlantT`; `player.planted`); anyone else through `lockTime`,
  which every walker and steering already honours.
- **The way out is the roll** (`Player.tryDodge` → `magic.breakCast(caster, 'roll')`): a charge
  breaks and costs nothing, a beam already poured keeps its cooldown (`castCancel`), the
  plant ends; bus `cast_broken {caster, why, held}`. `magic.castingState(caster)` says which holds you:
  'beam', 'charge', 'plant' or 'channel' (the Unkindling). A knock-down or a freeze breaks it as
  before (`interruptHold`, a downed caster's hold is cancelled).
- **Every weaver.** Lyra, a companion and enemy casters cast their bolts, heals and binds
  through `combat.shoot`/`castHeal`/her bind with a state lock (`setState('cast', lock)`), so
  they already stood; anyone who casts through `game.magic` is planted by the pose and held by
  a charge or a beam (tests/cast_plant.test.mjs: no NPC weaver glides). The Unkindling's
  channel holds you by its own lock each frame (§37.13), the same rule in effect.
- **Said once.** The coach's hold step and, the first time the stick pushes against a stance
  (`cast_stand`, once: `flags.standHintShown`), a toast: "You stand still to weave. Roll to
  break off." The Spellbook says it under the weave's numbers; CONTROLS and How to play too.
- **Tuning by play** (a weaver bot kiting with the Spark and a Blast over three wolves, a
  bandit camp and Varek, the rule on and off, at 1280x720 and on a sideways phone;
  `scripts/followup_check.mjs` for the feel by hand-held input): wolves 3.5–9.8 s standing
  against 4.8–5.4 s walking, the camp 5.2–10 s against 9.5–9.8 s, no more damage taken; Varek
  64.5 s standing against 58–73 s walking, with about a third more damage taken (299 against
  214–233: a weaver who stands is easier to hit, as meant). Nothing there is miserable, so the
  plant (0.24–0.4 s) and CHARGE_TIME (1.5 s) stay as they are; if hand play finds the boss
  harsh, shorten CHARGE_TIME first (the exposure is the charge, not the plant).

### 38.7 The dark path you can leave (the follow-up stage, plan §13c; the author: "when I want, I can stop and say no")

`src/story/villain.js`, `src/story/tempter_data.js`, `src/story/stays_done.js`.
- **Say no at any time** (`villain.endPact(how)`): in your own words in the chat (`END_RE`:
  "I'm done", "the pact is over", "I won't kill for you anymore"…, read before anything is
  worded) or the option "I'm done. The pact is over." The pact ends without warning anyone;
  you keep what you learned (`game.unkindle.learned` and any essence or price stay); he turns
  cold (`state.hostile`, his opinion of you drops: the chat's header says so) and is your
  enemy: on a later night, come within `STAND_RANGE` (84 px) and say nothing for
  `STAND_AFTER` (3 s) and he stands against you (`fight()`; a word to him holds him off for 8
  s). The hero ending stays open (downed, he comes apart). The broken word is Oathbreaker to
  whoever knows (`breakWord`: only he, unless you tell someone; warning someone afterwards
  teaches them). Warning the watch with a pact ends it the same way (`how: 'warned'`). Bus
  `pact_ended {how, kept, again}`.
- **Go back later at a higher price** (`offerReturn` → `acceptReturn`/`declineReturn`):
  "I want the pact back", "take me back"… He names the price: a named adult first (the toll),
  one more for each time you come back. Yes restores the pact with the toll as accepted asks;
  refusing a toll is refusing the pact (it ends again). Bus `tempter_return`.
- **His single asks, one at a time** (`offerAsk`, at most one a night, never the night of the
  pact; `acceptAsk`, `refuseAsk`): the game picks (`pickAsk`, in turn a person, a soul, a
  flame) and his persona or his lines word it. A person (`ASK_PEOPLE`, with his reasons: the
  captain, the huntress, the chapel keeper…; never a child, never Lyra, never whoever walks
  with you): done when they die by your hand (`villager_killed` by the player; he feels that
  flame go out), void if they die otherwise. A soul brought: the next soul you take (soul's
  `unkindled`) is carried for him and handed over when you next speak with him (the coldfire
  bar gives back what it gave). A flame put out: while agreed, the chapel altar's use is "Put
  out a flame" (an instance wrapper); seen (`sight.js`) it is a `flame_snuffed` rumour by
  meeting and opinion drops with whoever saw; unseen, Aveline (or Petra) finds it dark at dawn
  (`flame_found_out`, nobody knows who). Refusing one never ends the pact. Done is paid: an
  "after" pact's wages early (dark, then the blood price), else a weave part. Bus
  `tempter_ask {state, ask, gift}`.
- **What is done stays done** (`stays_done.js`): the dead stay dead, pact or no pact. The
  systems already pass things on (missions: `murder.standIn`; work and shops: `HEIRS`; the
  Moot chair and the heads: `chairOf`, the living heads; juries: `jurorsOf`); this module says
  it in one place, for what the village KNOWS (`murder.knownDead`): `staysDone(game, id)` →
  their missions (passed on, or ended), their work and shop, their Moot seat and the chair,
  the rites, who mourns, their story lines, and his ask. The Missions journal shows it: a note
  on every card whose giver is gone ("Captain Rowan is dead. Wys sees it done now."), a "What
  is done stays done" section under Active, closed missions under Done; `missions` toasts a
  pass-on once (`flags.passed_<id>`) and emits `mission_passed`.
- **He keeps his post and hears you out.** The Tempter does not perceive the village (no
  flee from its killers, no coming to see its dead: `perceive()` is empty, a flee or help is
  put back to his post, the walker stopped each beat), so a killing the bell announces never
  walks him off the gate. He does not go at dawn while the chat is still answering or holds a
  line of yours for him (`hearing()`): every message is delivered first. A price named on an
  earlier night and never answered is off the table the next night.
- **Saved** in `plugins.villain`: `ended, endedDay, endedNight, endedHow, oathBroken,
  oathKnownBy, hostile, returns, returnOffer, asks, askNight, soulHeld, flamesOut`; an older
  save reads with none of it.

### 38.8 Verifier A: what playing the author's items on three screens fixed

- **D3, the old habit forgiven once** (`combat._forgivenHabit`): a click on a person is the
  sword wherever it lands. The first sword blow in a life that a *mouse click* started
  (`input.clickSwingAt`, carried as `habit` from `Player.attack` through `combat.melee`) and
  that lands on a calm, lawful person (standing, not fighting, fleeing or afraid of you, not
  your lock target) is an accident: it lands, they yelp ("Ow! Watch it!"), no crime and no
  grudge (read while they still stand, and never the last of their health, as a text act:
  a built sword or a crit is more than a villager's whole health, and it used to knock them
  out and so read as a knockout, Version 12 verify), and the coach says once "T talks to whoever is in front of you. Striking people is
  a crime." (`flags.habitForgiven`). Every blow after it is a real one. J, Space, the pad and
  the phone's sword button are meant (a phone's tap on a person does nothing at all); a
  weave, a slap or a finishing blow is never the habit.
- **Lyra judges an unscreened blow by her own eyes**: a blow that was no crime (an
  accident, the forgiven habit) is screened by nobody; `murder.saw` read that as "she saw
  it", so she cried "Hey — me, not them!" from a field away. Now `sawBlow` null falls back
  to `seesActor`.
- **A notice never eats a click** (`.is-touch .toast` alone takes the pointer): with a
  mouse, the right-button cast and the sword land on the wolf behind a notice.
- **The companion's edge badge and their edge words** (`bubbles._badgeRect`): the badge is a
  fixed rect the bubbles stack around, so their pinned words are never drawn under it.
- **Fear on reopening the chat** (§29.3 above): the note on each opening, and "terrified of
  you" in the header.
- **Quiet while you are down, thoughts too**: her barks kept quiet while the player bled out
  unseen, but her shown thoughts did not ("The hearthwatch. I still wonder about it." pinned
  to the edge from a field away). `mind._showThought` keeps the barks' rule
  (`_mayShowWhileDown`: she sees you, or she is the one coming for you).
- **A cry for help you did not cause, by your own eyes and ears** (`ui.helpCryText`,
  standing rule 6): seen, it has a name ("Elda is shouting for help!"); heard and not seen,
  it is a sound and a place ("A muffled cry for help, from the Ember Kettle."); unheard
  (across the vale, behind too many walls), there is no notice at all. Before, every such
  cry anywhere named its victim to you.
- **The phone's Talk button keeps its word** (`touch.namedInReach`): a tap goes to whoever
  the round button names ("Talk to Elda") while they are still up and within three tiles,
  not to whoever a crowd has put nearest since the label was drawn.

### 38.9 Played by hand (independent verifier B: items 11–21, 24–26, 28 and the blood, society and polish leftovers)

What the author's list, played on three screens by real input, found and what changed. Each
has a test (`tests/verify_b.test.mjs`, the trial and dark-path tests) or a browser check
(`scripts/verify_b.mjs`).
- **Lyra can be caught** (item 11; V-7). Struck, she leaves you or keeps her distance and
  steps away at up to 1.3 of her pace; only a `flee` tired her, and the tiring never held (her
  pace is the stat pipeline's, written every frame). `murder.tireFlight` counts running from a
  stranger close behind her in any of those ways (moving away, fast, within 8 tiles), and
  winded is a stat modifier (`winded`, speed ×0.55, not saved, gone after 10 s at rest).
- **Her parting never takes your keys mid-fight** (item 11 × T-5). A blow while she says it,
  or her fighting you back, ends the scene (the letter on the table, as a walk-off); the chat
  the scene opens gives the keyboard back to someone walking or swinging (T, Enter or a tap
  take it). A beast she fends off on her way to you does not end it (§38.10).
- **No stale notices over a body.** "X is down! Reach them…" is keyed `down:<id>` and put away
  when they are up or dead; Lyra's death puts away her running notices about you
  (`companionship`, `deed:*`). `Toasts.dismiss(key | 'prefix*')`.
- **The trial hears the eyewitness** (item 15). A true defence an eyewitness bears out goes
  public to the Moot the same way a lie the watch gave away does (`checkDefence`: `supports`
  as `lie`); `saw` keeps who saw it with their own eyes, so the others are told "Elda saw it,
  and said so", never "you saw".
- **"I want to stop" ends the pact** (item 28). `END_RE` knows the common ways of saying it
  ("I want to stop", "I don't want to do this anymore", "I'm not killing anyone else", "cancel
  the deal", "the pact is broken"…); "I don't want to kill him" refuses only the ask (`NO_RE`).
  His chat's header button is his own: "The bargain" (`profile.dialogLabel`), not a shop.
- **Per knower, the arrest where you fall** (leftover). `Player.onDowned` settles the crime
  only when the guard who downed you knows of it (`combat.knowsCrime`); a villager is briefed
  as "shaken" by your crime (Lyra's walk-up conversation) only if they know of it.
- **A burned store looks burned** (item 21). `map.drawRoofs` calls an optional
  `roofDecor(ctx, building, geometry, ox, oy, time, alpha)` after each roof; the occupation
  blackens a burned building's roof, burns a hole near the ridge and lights embers for two
  days. Its owner's idle line is their loss (`occupation.burnedLine`), never their wares.
- **The shop shows its wares** (item 18, `src/styles/society.css`). Upright the trading panel
  takes the height and the wares scroll as one; sideways and on a computer the purse and the
  haggle share a row and "Done trading" stays in view; the Buy | Sell tabs are 44 px on touch.
- **Left as found** (not this verifier's to change): Lyra's own brief reads "Wanted by the
  guards right now" from the watch's record (`prompt.js willSection`: she has no `knowsWanted`
  of her own); Lyra narrates a place where she is, from far off (talk's leftover); a juror who
  votes not proven after hearing the eyewitness may still say "A fight, then".

### 38.10 The final merge (verifier A + verifier B)

- **Her parting scene and a beast nearby** (item 9 × §38.9). Verifier B ended the scene when
  she is "fighting back now", read as any fight (`behavior.currentTarget`): in the meadow a
  slime or a wolf is often near, she turned on it, and the scene ended before a word of it,
  the letter left on the table (r14b_story item 9 failed on all three screens). Now only a
  fight with you ends it (her target is you, or `fightingBack(player)`); a beast she fends off
  does not (`tests/r14b_merge.test.mjs`).
- **The plant, measured on a slow phone** (item 27). followup_check read the tap-cast plant
  from the first to the last planted frame; at 4x CPU one drawn frame runs several fixed steps,
  so that only bounds it from below ("100 ms over 2 frames"). `scripts/plant_span.mjs`
  brackets it with the frames either side, and the check also reads the plant the cast asked
  for (`Player.castPlant`). The game did not change; the feet moved 0.00 px throughout.

## 39. Version 12 join: stats x round 14b

Round 14b (§33–§38.10) joined with the stat points second pass (§26: points on three curves,
a percentage a whole share of the number before any percentage). Each seam below was read on
both sides and proven in play or in a test (`tests/v12_seams.test.mjs`, a guard for each;
`scripts/v12_ui_check.mjs` and `scripts/v12_saves_check.mjs` in the browser on three screens).
Only seam 8 needed a change at the join; the two verify passes (13, played on three screens;
14, read in the code) changed seams 4 and 8 again and fixed the round 14b rules the bigger
numbers broke; the final merge (15) played what the code reader left for a browser; the rest
hold by the rules named.

1. **Fight back, the hunt, the arrest.** No blow kills a person: at 0 health a villager, a
   guard, Lyra or a child is downed (`combat.isDownable`), and a blow on someone downed lands
   nothing (they are not `isAlive`); only the held finisher (`murder.onAttackPress`, 1.5 s)
   kills. So a 999-Might sword (581) downs Bram in one blow, the knockout Rowan saw is the
   crime he answers, and the plea, the downed bar and the finisher stay. Guards do not scale
   with your level; a level-15 stranger with all 42 points in Vitality (504 health, the old
   line 382) still falls to a watch that knows in tens of blows (63 of Rowan's against 48),
   and it is an arrest (`rescue.knowsWantedFallen`). Free stat points at 999 Vitality is
   practice: it was as far out of reach on the old line (6 a point to 9999).
2. **Finishers.** The finisher is a hold, never a damage threshold, so overkill cannot skip
   it. Its pose reads the point counts (`buildOf`: Might against Weave and Focus), which the
   curves do not touch: 999 Might is the sword's, 999 Weave the weave's.
3. **Killable Lyra, never a child.** Lyra at full health struck by a 581 sword goes down,
   never vanishes; the held blow kills her, the slot empties and Hobb and Wenna mourn. A
   child is only ever knocked down: "No. Not a child.", `murder.kill` and the Unkindling
   (`check`: 'child') refuse whatever the damage.
4. **Companions.** Nothing in `party.js` or `npc_companion.js` reads your points or
   `effectOf`; Lyra's level growth is her own (`LEVEL_GROWTH.lyra`, the points source is the
   player's only). But the speed ceiling the points come to (999 Grace, ~129 px/s) was set
   at Lyra's own top run "so a companion keeps up", and a villager ran at most 2.3x their
   own walk (a smith 92 px/s): behind 15 Grace points Bram was up to 12 tiles back and in
   reach a third of the time, behind 999 Grace 30 tiles back and popping up out of sight
   (found by the verify pass). So a companion behind you runs as fast as you go (×1.05, ×1.15
   past 12 tiles) up to Lyra's top run (`npc_companion.TOP_RUN` 128 px/s), never slower than
   before: Bram and Rowan stay within about five tiles behind 15, 30 or 999 Grace, as Lyra
   does (`tests/v12_verify_read.test.mjs`). Past that (hastes stacked to 226 px/s) everyone,
   Lyra too, falls behind and catches up out of sight (`CATCH_UP_TILES` 30), beside you
   about four seconds after you stop.
5. **The Unkindling.** It costs no health and no mana (§37: "the price is that it shows"),
   a fraction or an absolute alike: nothing to scale. At 4853 health or at 1 a take leaves
   both untouched and cannot kill you. The soul bar fills by the soul's strength, not yours;
   its +30% Sword and Weave power is a whole share (`pct`), like every haste. Your power in
   the strength check (`powerOf`) grows with the gentle curves, so a grown stranger takes
   stronger souls: the design's own reading ("Lyra grown into her power" resists a weak hand).
6. **Casting stops you.** `castMoveMul` and the plant act after the pipeline (`_accelerate`:
   the pipeline's speed x `castMoveMul` x ground; `planted` zeroes the walk), so the sheet's
   Speed and "40% = 40%" stay true while you stand. With 999 Grace and every haste (about
   200 px/s in the test, 226 with Oath and the wind) a cast plants you for `plantFor(plan,
   castSpeed)`; Focus's cooldowns never enter it (the same plant at 0 and 999 Focus); full
   pace after.
7. **Oath and the dark path.** Round 14b did not touch `prices.js`; the stats pass changed
   Oath's words only, and they name each share the provider gives (+30% sword, weaves,
   armor, crit; +10% speed and casting). +10% speed is 7.6 px/s at 0 or 999 Grace. The pact,
   its wages and leaving it (§38.7) read no stat.
8. **Gear words and the shop (changed).** The sheet said what a percentage is a share of;
   gear in the bag, the forge and the shop did not. Every percentage in words now goes
   through `stats.pctWords`: speed "+8% Speed (of your normal pace)"; a chance's own +%
   "+30% of your critical chance"; a number points and gear add to "+5% of your weave
   power"; a x1 multiplier nothing adds to stays "+8% Cast speed". The shop's ware detail (a
   tap) and its hover title carry `gear.wareWords` (rarity, slot and stats, or a draught's
   buff and minutes). Loot rolls and prices are untouched. The prices' own words and the
   coldfire bar's followed in the verify pass (`tests/v12_verify_read.test.mjs` holds every
   price, Oath's live shares included): Glass "+50% of your weave power" and Oath "+30% of
   your strength, weave power, armor and crit chance", numbers the sheet shows as a % that
   read as fifty and thirty more points; Berserk's and Oath's speed "(of your normal pace)"
   in the Spellbook's words (the chips keep "+40% speed", a number the sheet shows in px/s);
   Emberblood's burn "2% of your max health" a second; the coldfire bar "+30% of your Sword
   and Weave power" (`coldfire_view.boostWords`: the meter's title, the sheet's note; the
   number itself stays "+19%").
9. **Death, heavier.** The bleed-out window follows Resolve on the gentle curve to its 300 s
   clamp at 52 points; the countdown shows "300" inside its ring on every screen. The Last
   Stand's +35% speed is 26.6 px/s at 0, 50 or 999 Grace; Lastlight halves even 4853 health.
10. **Saves.** Real saves from Version 11 (2634ca5) and round 14b (aee713c) load onto the
    new numbers (health 202 → 245, sword 35.4 → 42, mana 132 → 159) with the wound (141) and
    the mana fill (30) exact, Bram walking with you, the pact, the soul bar, Garrick's
    record and every age kept; Reset, the chapel respec and Free on/off are exact
    (`tests/fixtures/save_{2634ca5,aee713c}.json.gz`).
11. **The HUD and panels.** With 999 Vitality, Focus and Might the HUD fits with Lyra, with
    Bram and with nobody; People, the Character sheet (its Next lines and the curve note),
    the shop and the trial fit and close with 44 px controls, upright, sideways and on a
    computer.
12. **Every round 14b script** passes on the new numbers with no script changed: r14b_story
    386/386, verify_a 155/155, verify_b 80/80, talk_check 102/102, party_check 137/137,
    blood_check 74/74, society_check 75/75, soul_check 164/164, polish_check 101/101,
    followup_check 128/128, stats_check 102/102 (and the older checks; ui3_check's 14
    failures are Version 11's own). None of them hard-codes a hit count or a health the
    curves move: they play at level 1 with no points, where the numbers did not change. Two
    failed once in the full batch and passed alone, neither near a stat: talk_check's bow on
    the computer (Hobb's opinion fell before the bow was weighed) and verify_a's L4 upright
    (the chat picked Mira, who had walked to 19 px, over Elda at 18).
13. **Played by hand (verify-play).** An independent verifier played the join on all three
    screens (a sideways phone at 4x CPU and an upright phone by taps and the stick, a computer
    by keys and the mouse), building strangers at level 1, 5, 12 and 15 by taps on the
    Character sheet (spread and piled; Free stat points through Settings, +10 tapped to 999;
    0/5/10/30/999 in each attribute read off the sheet, never falling), then: Bram struck in
    front of Rowan, both fighting back, the stranger falling and Rowan carrying him to the
    cell; a 590 sword downing Tobias in one blow, the first warning, half a hold let go, the
    full hold's sword finisher, the bell and the hunt, his pockets searched, a middle-click
    lock on Rowan; a known killer hunted and dropped by the posse, arrested and tried; Lyra at
    full health downed by one blow, her own warning, the hold; Pip only knocked down, "No.
    Not a child." for the hold and the Unkindling; Bram asked along in the chat and run with
    Berserk and a Swiftfoot Draught drunk from the bag (at most ~30 tiles behind, beside you
    2–5 s after you stop); a Spark cast at a run (feet planted, the whole pace after); the
    Unkindling at 4923 health and at 1 (both untouched); the pact left at the ruins gate;
    every bag, shop, forge and Spellbook line read; 300 s in the ring, the Last Stand at
    4923 and Lastlight halving it; Version 11 and round 14b saves continued from the title;
    People, the HUD with Lyra, Bram and nobody, and the trial with 999 Focus and Vitality.
    Four things were wrong, each fixed at its root with a test in `tests/v12_play.test.mjs`:
    - **A dead Lyra's mind cut ties.** Knocked out and finished at once (one 590 blow, then
      the hold), her autonomy still ticked, read her no longer downed as "she got up on her
      own" and cut ties from beyond the grave: "Lyra has cut you off. She is home with her own
      people now", her farewell and a letter. `Autonomy.update` now does nothing once she is
      killed (`isKilled`: the murder record or `flags.lyra_dead`, companion.isKilled's rule).
    - **The tempter could be unkindled.** A Free 999 build (Might and Vitality, or now Weave
      alone: power 1031 against his 600) read "close"; the take ran `combat.kill`, which only
      downs a person: he lay at the gate undefeated, and Lyra counted "a villager knocked
      out". His soul is beyond any build: `verdict` always reads `'resists'` for him (§37.1).
    - **The sheet's % stats gave bare multipliers.** Weave power 369% read "Base: +1, Level:
      +0.49, Points: +2.2" in its tooltip (at 999 Weave "+38.83" against 3983%). Every stat the
      sheet shows as a % now gives its parts in that % (`statTip`: "Points: +220%"), and a
      share on top reads "% of it", as a chance's did.
    - **The prices' words did not say what their % are of.** Oath "+30% ... crit chance"
      while crit went 33% → 43%; Glass "+50% weave power" while 149% became 224%. As gear's
      words (seam 8): Berserk "+40% speed (of your normal pace)", Glass "+50% of your weave
      power", Oath "+30% of your strength, weave power, armor and crit chance, +10% speed (of
      your normal pace) and casting". Numbers unchanged.
    Held as designed (not changed): an assault's crime is settled where the guard who knows
    drops you, so Lyra's warmth may lift you before the cell; at Free 999 a boss (Varek:
    ratio 0.15) can be unkindled, the design's "a hand much stronger". (This pass also saw a
    villager companion run at 2.3x their pace and fall ~30 tiles behind a hasted run; the
    code reader's pass, 14 below, has since made every adult companion keep up, item 4.)
    Every check passes after the four fixes (npm test 1313/1313; r14b_story 386/386,
    verify_a 155/155, verify_b 80/80, soul_check 164/164, followup_check 128/128, stats_check
    102/102, v12_ui_check 75/75, v12_saves_check 36/36 and the rest; ui3_check's 14 failures
    are Version 11's own, line for line).
14. **The code reader's verify pass** (`tests/v12_verify_read.test.mjs`, each test failing
    before its fix). Four seams the join missed, fixed: a villager companion keeps up with a
    Grace build as Lyra does (4, `npc_companion.TOP_RUN`); the old habit forgiven once never
    knocks anyone down whatever the sword (§38.8 D3: read while they stand, never the last
    of their health); the prices' and the coldfire bar's words say what each % is a share
    of (8); the Character sheet names the chapel's respec only while Sister Aveline lives
    (§26). Proven with no change: a child (Pip, 9; Tansy, 15) at 999 Might and Weave is only
    ever downed through every path (the sword, a blow on the downed, a burn, a status tick,
    a fall, `combat.kill` by you or by a boss, `murder.kill`, `murder.strike`, the
    Unkindling, old age); a save made whole on the old numbers loads its health as saved, a
    bigger maximum leaving the wound (the pipeline's rule; regen knits it). The bosses again
    on the joined game (`scripts/stats_sim.mjs --only bosses`, nine seeds, level 15, 30
    points): the sword 12, 6, 22, 16 s and the weave 10, 17, 12, 13 s against 412fcb8's 12,
    6, 22, 16 and 10, 13, 12, 12: Greyjaw's weave fight is about 4 s longer because casting
    stops you while he comes on (§38.6), the rest within a second. Left open, tuning rather
    than a seam: by level 15 every soul is easy for the Unkindling (ratio at most 0.27, any
    build, on either line), and at level 1 Bram (a defender, 58 health) is close (1.51), not
    easy as §37 reads; the screen's red hurt flash still grows by a blow's size (amount/40),
    not its share of your health as the vignette does.
15. **The final merge** joins both passes (each test kept: `tests/v12_play.test.mjs`,
    `tests/v12_verify_read.test.mjs`; both wrote item 13, so the reader's is 14) and plays
    what the code reader left for a browser, on a sideways phone at 4x CPU, an upright phone
    by one continuous stick drag and taps, and a computer by keys and the mouse:
    - **Companions keep up through the village.** Bram and then Rowan walked with a level-15
      stranger at 15 Grace (92 px/s) and at 999 (129 px/s) through the lanes from the general
      store, in at the Wayhouse door and out again, then east over the stream's bridge: at
      most 4.1–6.8 tiles behind, inside 8 tiles every frame, a top run of 97–103 px/s behind
      15 Grace and 128 (`TOP_RUN`) behind 999, no catch-up jump, in at the door every time,
      never once inside a wall, the water or a blocking prop (731–1333 frames a run), and
      beside you 0.02–0.41 s after you stop (12 runs, 114 checks).
    - **The longer words fit.** In the Spellbook's Price step a tap on Glass, Oath, Emberblood
      and Berserk shows each one's line, every % saying what it is of; with Glass, Oath and
      Emberblood running and a full coldfire bar the HUD card, a tap on each chip's toast
      (Oath's wraps to two lines upright), the sheet's Running now, the coldfire meter's hover
      title and the sheet's coldfire note all fit (75 checks).
    - **The respec line.** While Sister Aveline lives it names her quiet hour in the chapel;
      once she is dead it names Settings only, and with nothing spent it reads "Spend points
      as you level. Settings (Reset stat points) can give them back for free."
    - **The forgiven click at a real build.** Level 15, 42 Might, a steel sword (64 against
      Tobias's 46): the first mouse click on him with Rowan watching, a crit, lands only 45:
      he yelps ("Hey! Not at me!") and stands at 1, no crime; walked up to again, the second
      click (63) downs him and Rowan saw a knockout. On the phones a tap on him swings nothing,
      and the sword button is a meant blow, never forgiven (58 to 98: he is down, a crime).
    The red hurt flash (`renderer.js`: 0.55 a hit plus up to 0.4 by the blow's size) says
    that you were hit, not how much of you is left; the low-health vignette says that. Left
    as it is.

## 40. Round 15: the author's Version 12 playtest

The author played Version 12 on a phone (upright and sideways) and a computer and sent a
list (fourteen items; the round brief keeps his words). One subsection per item, numbered by
the item: shops 1, faces 2, the Unkindling 3, keeping a distance 4, trees and sound 5, the aim
highlight 6, the Leaning Flames 7, bosses 8 (and 8a, the numbers), iron 9, mana 10, lock-on 11,
People 12, the finisher's scene 13, the stray soul 14; then Antigravity's work as it stands (15).
The round-15 merge lost this section; round 16 put it back (§41.1).

### 40.1 The shop takes the panel on every screen (shop builder)

The author's list: on the computer the buy list cut off after two wares; upright the rows were
cramped and indented under the portrait. One sheet now lays out the shop (`src/styles/shop.css`);
the dialog wears `is-shop` while a shop sits in it (`src/ui/dialog.js`, a MutationObserver keeps
it true, so `.shop` itself is `display: contents` and has no box of its own). The face and last
words become a strip; the wares take the full width:
- **Computer**: buy and sell side by side, each list scrolling on its own, one line a ware.
- **Phone upright**: one list with Buy and Sell tabs, two lines a ware.
- **Phone sideways**: one line a ware.
- Purse, Haggle and Done trading share a row on the computer and sideways; Close and Done
  trading stay in view. The five old `:has()` shop rules in `styles.css` and `society.css` are gone.

Measured: 1280x720 Bram 2 of 4 buy rows whole → 4 of 4; Garrick 5 of 15 a list (Interface
size Large: 3); 390x844 rows full width, 5 whole; 844x390 4 whole. Played by
`scripts/shop_mission_check.mjs` on the three screens.

### 40.2 Faces drawn by the game, and the right one (people builder)

The author: *"Lyra put her emotions in emojis, and those emojis are the same as in phones…
change it for emojis in game."*
- **Drawn faces.** `src/art/faces_art.js` draws 32 pixel mood faces and 8 marks in the icons'
  palette (SVG runs, like `src/ui/icons.js`); `src/ui/faces.js` serves them with a text label for
  screen readers and tooltips. `emotions.js` names a face kind instead of an emoji, autonomy's
  tints too (an old save's tint emoji is read by its label). The HUD companion card and its
  phone corner, the Mind panel and the chat header show them; price chips, Spellbook tiles and
  the gift line use drawn marks; a mind's words lose any emoji before a bubble or the chat shows
  them (`stripEmoji`). A test fails on any emoji code point in `src` or `index.html`.
- **Any person's face** (`src/ui/person_face.js`) reads their real state: down, terror, dread,
  fight, grief, cold, else standing; a villager companion's card uses it as Lyra's does.
- **The right face.** Emotions gains *alarm* (a cry or a blow heard), *shock* (a scream:
  someone knocked down or killed) and *horror* (a finisher held over someone she sees). For 90 s
  after anything hard, or whenever a hard feeling is plainly felt beside a bright one, fear,
  anger or sadness names her mood: never the star-struck face of Version 12 after a killing.
  `barks.onSound` appraises what she hears before any line; `murder/lyra.js` `sawHold` appraises
  horror. Not saved (a reload forgets the last 90 s, by design).
Tests: `tests/r15_people.test.mjs`.

### 40.3 The Unkindling, a real contest (power builder)

The author's list from Version 12's report: "The Unkindling is too easy at high levels: by
level 15 every soul is 'easy'; with huge free stats even a boss can be taken." Measured on
Version 12 (`scripts/stats_sim.mjs --only souls`, a level's points a third each in
Vitality, Might and Weave): level 1, power 14, Bram close (1.51); level 7, power 66, every
villager easy (Rowan 0.50); level 15, power 133, every one easy (at most 0.25); Free 999,
power 2256, Varek, the Lake's Hum and the Bone Warden close (0.05-0.07): taken.

What changed (`src/magic/unkindle.js`, §37.1):
- **Your hold** (`powerOf`) is a contest of will: 14 + 1.4 a level, and the weave in you,
  your resolve, your health and your sword arm on a log (each doubling adds the same), so a
  build that piles points buys less and less: level 1 14, level 7 30, level 15 47, Free 999
  of everything 87.
- **Their hold** (`strengthOf`) is who they are: the body a little; the watch +14 (its
  captain +12 more), the hunt +24, a will in their traits +3 each (to 9: brave, stern,
  stubborn, fierce, proud, watchful, dutiful, patient in the wood, quietly strong, fearless,
  scornful, brave when it counts, wise, calm), faith (the chapel's keeper +20, the
  songkeeper +4), Lyra 18 + 3 a level; times how whole they are, asleep ×0.6, downed ×0.45.
  A creature (a wolf, a bandit) is mostly its body.
- **The odds**: `chanceOf(r) = 1 / (1 + (r / 0.85)^4)` for r their strength over yours, none
  at 1.6 or more. 85% or more is an easy pull, less a close one (longer, harder jerks).
  `begin` rolls them: a soul the roll goes against tears itself back somewhere past
  `KNOW_AT` of the pull and breaks free, and knows (the existing `resisted` path: it
  fights, it tells, the village hears). Being hit, a roll, a wall or letting go still break
  any hold.
- **Shown truthfully before you start**: the desktop hint reads "Hold F · Rowan · even,
  50%" (words: sure ≥ 90%, likely ≥ 70%, even ≥ 40%, unlikely ≥ 15%, barely, too strong),
  the phone's dark hand "Rowan 50%" with the words in its label (`src/ui/unkindle_view.js`
  reads `unkindle.odds(e)`: the same numbers the roll uses).
- **Bosses and the tempter are never taken**: they shrug it off at once whatever the build
  (never held, no stun to chain); a boss was taken by "a hand much stronger" until now.

Now (the same table): level 1 Elda, Bram (0.48, 90%), Mira, Alder easy, Wys close (11%),
Hess, Rowan and Aveline break free; level 7 Rowan 15%, Hess 25%, Aveline 34%, Lyra 68%, Wys
73%, the rest sure; level 15 Rowan even (50%), Hess 66%, Aveline 74%, the rest sure; Free
999 every villager easy (Rowan 0.46), every boss and the tempter too strong. Tests
(`tests/r15_power.test.mjs`, failing on Version 12): the reading at 1, 7 and 15; bosses and
the tempter at Free 999; the roll played both ways on Rowan at level 15 (taken, or he breaks
free past `KNOW_AT` and knows). `tests/coldfire.test.mjs`'s boss test now says never.
Played in the browser on three screens (`scripts/power_check.mjs --only soul`).

### 40.4 Wary people keep their distance (people builder)

The author's list: people wary of you only said so. `src/ai/social/keep_gap.js`, called from
`npc.think()` before the talking check:
- `gapFor` reads who they are to you (`GAP`): opinion under 30, wary, 3 tiles; under 15, cut
  ties or cold today, 4.5; afraid of your dark magic, 4; dread of a killer, 6; a child one tile
  more. Terror stays the murder code's flight.
- `keepGap` steps back inside the gap (faster when you are close), then holds, facing you, until
  you are 1.5 tiles past it; pressed (you keep closing in, or they are backed into a wall) they
  walk off home or away for 22 s, hurrying while you follow close.
- **Talking is never locked**: they hear and answer from where they stand; while you talk the
  gap drops to talking distance (a wary merchant still trades at 40 px). Never on a companion's
  duty, asleep, down, fighting, fleeing or helping. The gap is a passing state, never saved.
Tests: `tests/r15_keep_gap.test.mjs` (the headless village).

### 40.5 Trees muffle sound; a sound finds its way out of a building (people builder)

The author: *"sound passes through cheese"* (trees). `src/ai/hearing.js`, the one rule for ears:
on an open-air line each standing tree takes `LEAF` 0.8 of what is left of the reach (a berry
bush half as much, a forest-floor tile 0.12), down to `LEAF_MIN` 0.25; two trees or more
between (`LEAF_MUFFLED`) and it is only "muffled". Stumps and felled trees do not count. Talk
passes trees (`chat_target.whyNotHeard` asks with `leaves: false`).
Indoors the old single-open-door detour became `roundPath`: a distance field over the
building's floor and door tiles from the indoor end, leaving by an open door in a straight
clear line, so a scream in the Kettle's back room reaches the street through the room's gap and
the open front door. Two outdoor points keep the one-door rule (a first cut that wrapped sound
round a house in the open changed who answered a fight, and was taken back).
Tests: `tests/r15_hearing.test.mjs`; the Version 11 hearing tests unchanged.

### 40.6 The aim highlight goes when the cast does (hands)

The author: *"when I use a spell and I leave it, the highlight of where it would go or where
I can aim it stays on."* Played in the browser on the Version 12 build
(`scripts/hands_check.mjs`, run on c484794 for the bug and on the branch for the fix):

- **On the computer** the faint guide of the marked weave (`weaving.hover`) stayed under the
  mouse for 2.5 s after every cast, and all the time while a foe was within 220 px: after a
  key, a hotbar click or the right button was let go, the bolt's band or the landing ring
  was still drawn. It is now an opt-in, off by default (Settings > Controls > Mouse: "Aim guide
  between casts", `aimGuideIdle`), and even then only in a fight, while the mouse or the right
  stick aims, never while a press is down and never as an afterglow. The old "Aim guide" key
  (`aimGuides`) is still honoured when a saved setting has it off.
- **On every device** a hold the runtime let go before the release (a roll breaks the charge,
  a stun or a freeze, a beam run dry, another weave taking over: `castHold` returns null, or
  `dropHolds`) stayed in `weaving.casts`, so its preview stayed drawn while the finger or the
  key was still down (the phone held upright showed the frost throw's landing ring after the
  roll). Such a cast now leaves `casts` at once; letting go later casts nothing.
- The rule: an aim preview is drawn only while a weave is pressed or held (`weaving.aims`),
  and nothing of it outlives the release, a cancel (dragged back onto the button), a refusal
  (mana, cooldown: nothing is drawn at all) or the runtime letting it go. Planted casting
  (§38.6) follows it too. `tests/r15_hands.test.mjs` holds each path (keys 1-4, the hotbar
  click, the right button and the pad trigger, a tap, a drag, a full charge, a drag back, a
  refusal, a let-go hold, planted); `scripts/hands_check.mjs` plays them on the three screens
  and a 4x-throttled sideways phone.

### 40.7 The Leaning Flames can be ended (shop builder)

Played from a new game: the spark flew at the altar, Sister Aveline stood before it and it
struck her; a giver you have just hurt offers no mission options, so the errand sat at "Return
to Sister Aveline" for good. The same trap stood in every weave errand set in a lived-in place
(Bram's smithy, Pip's square, Sabeth's vats). Now a weave made for an errand's showing (a
current `weave` objective whose place, parts and hour fit) spares the people round it:
`magic._newCast` asks `missions.showing(caster, plan, aim)` and sets `cast.sparesFriends` (the
hook `canAffect` already read); a friend under the cursor is not made the mark. Borrowed parts
from "Try all magic" still do not count, and now say so once a mission. Outside a showing a
spark still hits a friend, as an accident.
Tests: `tests/r15_shop.test.mjs` (every weave objective of every mission, done with the real
Weave and a friend in its line).

### 40.8 Bosses, too easy (power builder)

The author: "Bosses are literally too easy. My level is 7. I just killed the boss on the
right of the map, and I … put every single thing I can on my spells, and I literally killed
her in 2 hits … fully charged"; later: "I don't think the 3 or 2 minutes fights are enough
… if I wanted to do it alone, like 4 minutes or like something that is really hard … There
is no time limit, but like make it have a really good damage and a really good defense."

**Reproduced** in the browser on the computer (`scripts/power_check.mjs --only fight`,
Version 12): level 7, every point on spells (9 Weave, 9 Focus, a pool of 128), the strongest
weave that pool fires at full charge (*Triple Great Magma Orb*: an orb of fire and earth,
multishot, big, volley; 62 mana, 125 at full charge), held on key 2 at the Lake's Hum: one
charged cast took half her bar, and she fell 17 s in. Headless, one such cast deals 1089 to
a boss's body (her whole health was 440); at level 9 the strongest (*Triple Echoing Ore
Bomb*, 82 mana) deals 2515. The stats pass had measured only Sparks.

**The fix, a mix chosen by play** (§22.3's new target):
- **Health and armour by what can be built**, and each boss names the level it is meant for
  (`defs.js`): the Mother of Slimes 4 (560 → 2000, armour 0 → 3), Varek 5 (520 → 2300, 2 →
  6), Greyjaw 6 (600 → 5000, 1 → 4), the Lake's Hum 7 (440 → 3000, 1 → 4), the Bone Warden 9
  (560 → 3200, 3 → 8). Resistances by damage type (`resist`): Varek fire ×0.5 (his fire never
  goes out), iron ×0.8; Greyjaw frost ×0.6, wind ×0.5, fire ×1.25; the Mother poison ×0.25,
  water ×0.7, fire ×1.3; the Lake's Hum water ×0.25, frost ×0.6, storm ×1.3; the Warden dark
  ×0.25, poison ×0.3, light ×1.3.
- **They hit hard**: Varek 11 → 18, Greyjaw 10 → 17, the Mother 9 → 15, the Lake's Hum 10 →
  12 (her waves and geysers come often), the Warden 12 → 21: a level-5 stranger with no
  Vitality (86 health) drops to five of Varek's blows, four slams.
- **No burst** (`boss.js`): one blow takes at most 3% of a boss (`capBlow`, asked by
  `combat.damage` after armour and crits: the only line outside the bosses); a hand that
  strikes it for 4% inside about two seconds raises its **guard** (3 s; a ring of its colour
  and "guarded" over it; bus `boss_guard { id, on }`): 12% of each blow gets through, and
  struck as hard again while it guards it holds on longer, to 6 s. When it falls the slate is
  clean: an opening. Each hand counts on its own, so a companion's blows add to yours.
- The Mother's drink (24 a child, was 16) and Greyjaw's retreat (5.3% of him) read the new
  health. No time limit, no enrage.

**Measured** (`scripts/stats_sim.mjs --only power-bosses`, three bot fights a cell; the bot
walks in, swings or casts, steps and rolls out of every marker it sees, fights the adds,
walks round what it is stuck behind and drinks up to three potions; "good" is two thirds of
the points in Might or Weave and the rest in Vitality or Focus): see the table in §40.8a.
The bot cannot win against the Mother or the Lake's Hum at any level, Version 12 or now
(it backs into her pools and stands in the Lake's waves): those two were played by hand.

### 40.8a The numbers, before and after (power builder)

`node scripts/stats_sim.mjs --only weaves,power-bosses,souls` (the game's own pieces,
headless; three bot fights a cell, 900 s at most; "half" is every point on spells, half
Weave and half Focus, the author's build).

**The strongest weave and its cost** (two essences; what one full-charge cast deals to a
boss's still body, armour 1, no guard: the weave's own strength; the pools did not change:
level 7 58 / 128 / 194 and level 9 64 / 156 / 243 for all-Weave / half / all-Focus):

| | Version 12 | Now |
|---|---|---|
| Level 7, 3 twists, the strongest at all | Triple Shadow Iron Bomb, 64.6 (full 129), 1875 | the same, 145 (full 363): only an all-Focus pool casts it, uncharged (145 of 194); none charges it |
| Level 7, the strongest the half pool fires fully charged | Triple Great Magma Orb, 62.3 (full 125), 1089 | Piercing Ricochet Magma Bomb, 51 (full 128), 238 |
| Level 9, 4 twists, the strongest at all | Triple Echoing Ore Bomb, 82 (full 164), 2515 | the same, 201 (full 502): uncharged it drains 83% of an all-Focus pool, no level-9 pool charges it |
| Level 9, the strongest the half pool fires fully charged | Triple Echoing Magma Bomb, 76.9 (full 154), 2077 | Triple Swift Shadow Iron Bolt, 62.3 (full 156), 1092 |
| Full-charge Sparks from a full pool, level 7 / 9 (all-Weave, half, all-Focus) | 7 / 16 / 24 and 8 / 19 / 30 | 5 / 11 / 16 and 5 / 13 / 21 |

**The bosses** (seconds to win, or wins of three; "good" = two thirds in Might or Weave,
the rest in Vitality or Focus, three potions; the bot cannot beat the Mother or the Lake's
Hum at any level, on Version 12 or now, so their numbers say how far it got):

| Boss (meant level) | Version 12 at its level: all Weave / the strongest, charged | Now at its level: good sword / good weave / the strongest | Now at level 15: good sword / good weave / the strongest |
|---|---|---|---|
| Varek (5), 520 → 2300 | 26 s / **2 s, one cast** | 1 of 3 (the bot fell 2) / fell, Varek at 276 / fell | 103 s / 97 s / 1 of 3 |
| Greyjaw (6), 600 → 5000 | 34 s / 19 s | 1 of 3 / 1 of 3 / 1 of 3 (the rest still fighting at 900 s) | 134 s / 1 of 3 / 1 of 3 |
| the Lake's Hum (7), 440 → 3000 | 19 s / 15 s (by hand: 17 s, one charged cast took half) | to 2284 / to 910 / to 2025 (the bot falls to her waves) | to 1944 / 1 of 3 / to 491 |
| the Bone Warden (9), 560 → 3200 | 22 s / 15 s | 304 s / 192 s / 158 s | 198 s / 108 s / 98 s |
| the Mother of Slimes (4), 560 → 2000 | the bot fell 3 of 3 (as now) | to 654 / to 1446 / to 1658 | 2 of 3 (251 s) / 1 of 3 / 1 of 3 |

Version 12 at level 15 with the strongest charged weave: Varek, the Warden 2 s, Greyjaw
4 s, the Lake's Hum 7 s. Now the shortest win anywhere is 87 s (all Might at level 15 on
Varek): no burst. Three fully charged casts of Version 12's level-7 orb (a bottomless pool)
take 19% of the Lake's Hum (`tests/r15_power.test.mjs`); in the browser one charged cast
of the strongest the author's pool now fires took 84 of her 3000.

Stats pass promises (§26), kept and re-read in `tests/stat_curve.test.mjs`: points are felt
(five Vitality are two more of Varek's blows, ten four; five Focus are still at least six more
Sparks from a full pool, ten thirteen); a levelled invested character beats a lower boss, faster
with points, never in a burst; death stays dangerous (a level-5 stranger with no Vitality
drops to five of Varek's blows); percentages give their full share (nothing here touches
the pipeline; the surcharge is on mana, the guard on the boss).

**Checks (power builder).** `npm test` 1329/1329 (`tests/r15_power.test.mjs` new; the boss,
charge, budget, Unkindling, coldfire and stats-pass tests re-read where a number moved, each
named in its commit); every browser check of the brief one at a time: smoke both ways,
playtest 22/22, phone_check 1324/1324, controls 87/87, menu 195/195, cutscene, fight and
murder shots, world, home_ui 38/38, death 86/86, seams 83/83, talk 102/102, party 137/137,
blood 74/74, society 75/75, soul 164/164 (it found the taken flame's fill: fixed,
`fillStrength`), polish 101/101, followup 128/128, r14b_story 386/386, verify_a 155/155,
verify_b 80/80, stats_check 102/102 (its Varek fight re-read for the new target: the sword
lands, a quarter of him or more in 90 s, never a burst; on the phones the first two cuts read
the sheet's sword less his armour, then his guard), v12_ui 75/75, v12_saves 36/36, minds_play
(alone), ui3_check 56/70 (its 14 failures are among Version 11's 16), and
`scripts/power_check.mjs` 51/51 on the computer, a sideways phone at 4x CPU and an upright one.

### 40.9 Iron needs a pickaxe (hands)

The author: *"I can like break iron without any specialized tools. Why is that?"* In Version
12 an iron ore vein (`Rock`, `objType` `'ore'`) was mined by the use button or the attack
button's work swing with bare hands (2 ore a vein on the phones), and a Strike or a heavy
weave forced an iron hasp. `src/world/tools.js` is the rule:

- **What needs which tool** (`TOOL_FOR`): an ore vein and an iron hasp want a pickaxe. Plain
  rock, glow crystal and wood are as they were (the hands and the sword work them).
- **The vein.** Without a pickaxe in the pack the prompt reads "Mine iron: needs a
  pickaxe" (with one: "Mine iron ore (pickaxe)"; both fit the upright phone's use-button tag,
  where the first cut, "Mine iron ore: needs a pickaxe", was cut to "…needs a pick…"); the
  use button says "You need a pickaxe for
  iron. Bram sells them at the smithy, and the quarrymen keep a spare in the tool chest by
  the ore cart." The attack button still takes the vein (`Rock.needsTool`, player
  `_findWorkTarget`): a work swing that jolts and clinks off it and says "Your blade only
  rings off it", never a sword blow at whoever stands beside you (found in the browser: the
  first cut of this made it a sword swing, which struck Lyra). The sword's arc and every
  weave (Strike, heavy, beams) ring off it too (`BREAKABLE.ore = { iron: true }`): a missile
  stops at it, nothing breaks, nothing is given.
- **The hasp.** A locked chest without its key opens to a pickaxe at the chest (the use
  button, then "Break the hasp", still theft if it is someone's and seen); bare hands get
  the word only (no offer), and no blow forces it.
- **Where a pickaxe comes from.** Bram sells it (24 coin, 3 a day, `trade.js` WARES and
  DAILY; he buys it back) and the quarrymen keep a spare in the quarry tool chest
  (`quarry_tools`, tile 21,24 by the ore cart, a loot chest: taking it is no theft). Bram's
  ore errands (Ore for the Hinge, 3 ore; Hot Blood, 4 ore and a crystal) are doable the day
  they are given: the chest is beside the veins, and Bram's progress lines say "Take a pick
  to them. Hands won't." The quarry's 5 veins give 1-2 ore each and come back in 2 days.
- **Who else digs.** Only the player carries tools as items; Bram, Tilly, Lyra on Bram's
  errand and a companion sent to dig work with their own pick (`hasTool` is true for them).
- **Saves.** Old saves load as they were: ore in the pack, a mined-out vein (its `depleted`
  and `regrowAt`; a half-swung vein's progress was never saved), and the quarry tool chest
  appears in them (a generated object; the vale's other 3662 objects and every entity are
  unchanged, diffed against c484794). `tests/r15_hands.test.mjs` loads the round 14b save
  fixture with ore and a mined vein written into it.

### 40.10 Spells cost more (power builder)

The author: "Do not decrease the mana. Increase the mana of modified spells and spells in
general, because I can literally just do whatever I want, put whatever I want in spell, and
with a level 9 I can like cast the strongest spell, which I think is like 80 something mana."

Measured on Version 12: every weave's cost was the budget's, clamped at 90, so the
strongest stacked weaves all sat at 62-90; a full charge cost ×2 for ×2.5 harm. At level 9
the strongest two-essence four-twist weave (*Triple Echoing Ore Bomb*) cost 82 (164 full),
inside the half-and-half pool (156) and the all-Focus one (243).

What changed (`src/magic/balance.js`, `compile.js`, `twists.js`, `magic.js`):
- `costSurcharge(shape, essences, twists)` on top of the budget's cost, on mana only (harm
  is the budget's, untouched): every weave ×1.15; each essence past the first +25%; each
  twist +12%; a strong shape its own (nova and rain ×1.25, orb ×1.2, throw, beam and summon
  ×1.15, blast ×1.1, rune and wall ×1.05). `plan.costBudget` keeps the budget's number
  (the band is held on it), `plan.surcharge` the factor.
- `COST_MAX` 90 → 600: no ceiling a weave meets.
- A charge costs as much more as it hits: ×(1 + 1.5k) (×2.5 full; the charge twist ×(1 +
  2k), ×3), `plan.chargeMana`; `magic.chargedCost(caster, plan, k)` is what `_pay` takes
  and what the controls cap a charge at.
- Max mana, Focus and regen are untouched (the stats pass numbers stand: level-9 pools 64,
  156, 243). The level gate on essences stays as it is: two to a weave, a third from Sabeth's
  *Two Colours at Once* (a mission, not a level, though the author read it as one).
- **The Spellbook shows the true cost**: the Mana tile reads `costOf` (gear and prices that
  change it included) and a line under the numbers says "A full charge takes 502 mana (you
  hold 128)." (a phone shows no tooltips). Its notes say ×2.5 and ×3.

Numbers (Spark → old strongest): the Spark 4 → 4.6 (full 8 → 11.5); a fire bolt 7 → 8; a
two-essence two-twist bolt 18.6 → 33.2; the level-7 orb 62.3 → 146 (full 125 → 365); the
level-9 bomb 82 → 201 (full 164 → 502). From a full pool at full charge, see §40.8a.
Practice and "Try all magic" work unchanged (the trial lends parts, the pool stays yours).

### 40.11 Lock-on takes the training dummy (hands)

The author: *"I cannot focus on a training dummy."* `game.lock` took only actors; the dummy
is a world object. `isTargetProp` (the dummy: the one thing made to be struck that is no one)
is now valid beside every actor: a middle click on it, G or the phone's long press on the
sword button (the nearest in front: foes still come first), the wheel's cycle. Weaves aim at
it from every source (`weaving.aimFor`), the attack button turns to it and swings (the arc
lands on it, `player.attack`), and the reticle names it ("Dummy") without a health bar (it
never breaks). Props that only break in passing (trees, barrels, rocks) are not targets: G in
a wood would lock a tree instead of the wolf behind it. Every hittable actor kind is held to
lock in `tests/r15_hands.test.mjs`: each creature species, a villager, the tempter, the five
bosses in their fights (the Lake's Hum under the water and Greyjaw by day are not there to
hit, nor to lock), the downed.

### 40.12 People, and asking anyone along, are always there (people builder)

The author: *"Lyra left me… I can't see the people's views on me, and I can't ask anyone else
to be my companion."* People lists every villager (met first, then "Not met yet"); its You page
has "Who walks with you" with Ask buttons (44 px) for the nearest adults, Lyra again unless
gone; each view row opens a page. A villager's chat chips offer "Will you travel with me?" to an
adult (never a child). Walking alone, the HUD keeps an empty companion slot that opens People.
With Lyra, without her, after she leaves, after cut ties and after her death the panel and the
ask stay. Tests: `tests/r15_people.test.mjs`.

### 40.13 A finisher plays a killing scene (shop builder)

The author: *"if I finish someone, there is still no cutscene of me killing them."* The kill
still happens at the strike (witnesses, the record, the hunt unchanged); over it a 2.6 s scene
plays in real seconds (`src/murder/finishers.js` `SCENE`, `src/ui/finisher_view.js`,
`src/styles/finisher.css`, the pose in `src/entities/player.js`):
- **raise** (0–0.8 s): the camera closes in (a 1.8x scale of the game canvas round the pair,
  never showing its edge), letterbox bars slide in with "Tap to skip" / "Click or press any key
  to skip", the HUD, touch controls, chat and notices step aside, time slows to 0.35; your sprite
  lifts the blade (or raises the weaving hands, by the build); the victim's hand comes up;
- **drive** (to 1.05 s): the swing, a hit-stop, the low hit, the build's slash or bolt;
- **fall** (to 1.9 s): the hand drops, the body jolts once, a faint warmth rises and fades
  upward; the death sound; the pace comes back;
- **out**: bars and camera go back; you stand exactly where you were.
Never a trap: a tap, a click or any key (not the one still held for the blow) skips it; a wall
clock ends it if the page stalls. Reduce motion (or Finishers: brief) plays a 0.9 s still
version. Children never reach it. The scene pins the player and takes the next key, so check
scripts wait it out (scan #39). Known gap for round 16: a lock-on bracket set before stays on
screen through it (scan #43, screens builder). Tests: `tests/r15_finisher.test.mjs`.

### 40.14 No soul flies into you off the dark path (shop builder)

The author: *"there's a soul that leaves their body and goes to me, even though I haven't gone
into the… evil side of the story."* Found by playing it, two things moved from a body into you:
1. A boss's glyph-shard leapt out of the dying body and, with you beside it, was pulled into you
   while the boss's pale soul was still rising. Now a rising shard only rises and hovers until
   the soul-rise is gone (`SOUL_GONE` 3.2 s, `src/bosses/shard.js`), and cannot be taken by touch
   before; walking up to it afterwards still takes it.
2. Dark's *drained* status (Shadow, a Bone Warden reward) shed wisps that flew straight at
   whoever drained it. They now rise and fade upward (`src/magic/fx_status.js`); the heal is
   unchanged.
The logic held already and a test now keeps it: a new game, a bandit killed by the sword and
Bram finished by the held blow give no coldfire, soul tally, unkindled death, dark sign, pact or
dark essence; the pact path still draws the soul in. Tests: `tests/r15_soul.test.mjs`.

### 40.15 Antigravity's work, as it stands (27–29 November)

Between the round-15 merge and round 16 the author worked in Google Antigravity
(`docs/ANTIGRAVITY_HANDOFF.md`). What it left, as found on `09f75ad`, and who in round 16
changes it (§41):
- **The round-15 merge** (`ef7b997`) squashed the four round-15 branches into one commit and
  kept Version 12's DESIGN, IMPACT and LORE where they clashed; round 16 put the lost parts back
  (this section and §40.1–40.14). With it came small fixes ("msg9", `tests/r15_msg9.test.mjs`):
  a dead person no longer satisfies a scene's `npc_near:<id>`; the Lake's Hum's gear washes up
  on the island (`shardSpot`); a body killed in bed and carried stays where it was dropped when
  nobody sees the carry; "hear me and I'll spare you" reads as a threat. A body found during the
  carry still went back to its bed (scan #10; fixed in round 16, §41.4). Every "spare you" became
  a threat; round 16 keeps only a conditional one (§41.3).
- **How the game asks Claude with your own key** changed (`src/ai/brain/providers.js`): it forced
  one tool on every request, which current Claude models refuse. Round 16 restored §13's call
  (Version 12's shape, the model chosen automatically; §41.3).
- **Harvest**, a soul-ripping weave in the Spellbook (Dark, Frost, Storm only; multishot, no
  Big) with its own sound, icon and pact gift: **removed in round 16 at the author's word**
  ("i told it to remove the harvest spell"; §41.1). The Unkindling stays the one soul spell.
- **Draining staggers** (the author: "draining should stun, bosses too"): the Leech twist
  staggers what it drinks from (`src/magic/twists.js`). Round 16 keeps it on ordinary foes and
  bounds it on bosses (§41.1).
- **People who see dark magic fear you** (`src/society/dark_suspicion.js` `onSeenDarkMagic`):
  kept for the Unkindling, in canon words, never in practice (§41.1).
- **Number-only casting**: right click no longer casts (`src/core/input.js`); on the computer a
  weave is cast by its number key or a click on its slot, the selection (wheel, Q, R) casts only
  from a pad's trigger (`src/ui/weaving.js`). It left the right-click mark on the hotbar and the
  help texts describing right click (scan #14); round 16 took them away and made the choice of a
  weave the gamepad's alone (§22.4, §41.4).
- **Idle bosses stay whole**: before its fight a boss takes no harm from anyone but a direct,
  non-ticking blow of the player (`boss.hitMul`, `combat.canHarm`), and a fight that starts
  without the player's own blow starts at full health (`BossManager.startFight`).
- **Companions forgive stray hits in a boss fight** (`behavior.onHitByPlayer`,
  `autonomy._playerHitLyra`): for Lyra only, and every sword blow. Round 16 made it one bounded
  rule for whoever walks with you, inside the deliberate/accident rule (§16.2a, §41.3).
- **Group chat**: words said aloud reach everyone near (`village.sayAloud`): the named one's
  brief says who else heard (`brief.aloud`), the others' batch sees the named reply, and every
  reply is written as a note for every hearer and a memory for Lyra. Round 16 (§41.3): no
  "Nobody answers" when Lyra will answer; overheard words go to their own short list.
- **Longer notices** (`src/ui/toast.js` life 5.5 / 7 / 8 s, was 3.6 / 5 / 6) and a **Notices
  panel** (the last notices, from the Menu, a HUD corner button and the H key, which took H from
  the call for help while you were down). Round 16 (scans #1, #19, #22, #23, #42; §24, §41.4):
  a corner bell only, at the author's word; H never while you are down; game-clock stamps, saved;
  on a phone a notice with others waiting keeps Version 12's time.
- **Three new bosses** (`src/bosses/ai_stag.js`, `ai_storm.js`, `ai_shepherd.js`, art in
  `bosses_art.js`, intros in `src/story/scripts_bosses.js`): the Hollow Stag (level 8, 3400 hp,
  frost), the Thundercrown (`storm_echo`, level 10, 3800 hp, storm) and the Iron Shepherd
  (level 11, 4400 hp, iron), with clearings carved into the vale at tiles (106,105), (38,12) and
  (142,98), four lore entries and one mystery (`old_wardens`). Round 16 moved them out of the
  vale and built them like the first five (§41.2).

## 41. Round 16: the scan's fixes

A deep scan of the game Antigravity left (`09f75ad`) found 45 problems. The author read the
report and decided: fix all 45; remove the Harvest spell entirely; Notices becomes a corner bell
only (H opens it on a computer, never while you are down); publish when every check passes. The
base fixed what everyone else builds on; three builders (bosses, talk, screens and tools) forked
from it. Numbers in brackets are the scan's. Each builder writes its own subsection.

### 41.0 Merge

How the three joined (branch `r16/merge`, cut from the base `ee8eda4`). Bosses, then talk, then
screens and tools were merged with merge commits. Bosses and talk went in clean; screens met only
documents (§40.15's msg9 bullet now names who fixed #10 and #24; IMPACT keeps both new save rows).
Every builder's tests and check script are kept. Then the seams, each proved by a test in
`tests/r16_merge.test.mjs` or by `scripts/r16_story.mjs` in the browser:

- **The bundle.** Talk's new `village.overheard(id)` was hidden by the older
  `overheard(e, said, local, reply)` of the same class (esbuild warned). It is `overheardBy(id)`;
  the test fails the build on any bundling warning.
- **Lyra's boss memory (bosses, #13) against the forgiveness rule (talk, §16.2a).** Two stray
  blows are forgiven, more count, so Lyra can turn on you mid-fight. The memory still wrote "We beat
  … together" and queued the win line. `BossManager.lyraTurned()` reads her fight-back target, her
  companionship against her verdict at the start and `lyra_gone`: a Lyra who turned keeps no
  "together" and has no cheer. Two forgiven strays keep "together".
- **Harvest gone (base) against the pact (talk) and saves.** A save from Antigravity's build also
  lists `harvest` among the villain's gifts, which round-tripped forever. `Villain.deserialize`
  keeps only gifts the pact can give. Two real saves are fixtures, made in their own builds by
  `scripts/r16_old_saves.mjs`: `tests/fixtures/save_09f75ad.json.gz` (pact before with Harvest on
  slot 1, Lyra told of the Unkindling, the stag beaten, standing in its old meadow clearing) and
  `save_c484794_pact.json.gz` (Version 12, pact after). Their settings carry a neutral placeholder
  for the saved model: no model identifier enters the repository. Both load, play and round-trip,
  in the tests and in the browser (`r16_story` oldsave_ag, oldsave_v12); plain consent and his
  chip seal Version 12's gifts and nothing names Harvest.
- **The new errands (bosses) against beaten bosses in saves.** An errand for a boss already beaten
  (the stag, in an Antigravity save) waited forever for a fight that cannot come; it is done at once
  (`missions/system.js`), and waits as before when the boss stands.
- **The warning before an arena (bosses, #4) against the toast queue and Notices (screens).**
  Walking up a track unannounced, the warning comes at nine tiles past the clearing's edge and the
  sight of the clearing marks the map at six. Both used the boss's one running-notice key, so the
  mark overwrote the warning's words half a second after they showed, on every screen, and Notices
  lost the warning too. While a warning is up under the key, `boss_trails.note` raises the mark as a
  notice of its own (it waits its turn on a phone); `Toasts.noteHistory` makes a keyed update that
  changes its tone a new entry ("+5 Wood" still grows in place). The bosses builder's reordering of
  `toasts.items` (the warning first in line on a phone) works with screens' `toast.js` as it is and
  is kept; an `urgent` option there could replace it later. In the browser the bell opens Notices
  with both, and the boss bar covers neither the bell nor the Menu on the three screens.
- **Seams proved and found whole** (tests and browser, no code change): down in a boss fight at
  Lyra's side loses the fight, she keeps no win and says none, and H's call brings her; Bram at your
  side with Lyra in the village forgives two strays, the boss falls, Lyra keeps nothing and is not
  heard, and the call brings Bram (screens' H while down, the death view's button on phones); the
  Last Stand loses the fight when you go down, and a fresh fight won burning is one "together" that
  stands after the burn-out; the offline mark lives in the chat, no offline notice piles into the
  toasts or Notices, and the bell opens Notices after the chat; BOSS_REWARDS names each new boss's
  own price and gear, no merchant sells either, and one who buys the gear pays a whole price.
- **`scripts/r16_story.mjs`** walks the author's four decisions, all 45 items and these seams in a
  real browser on the computer, the phone held sideways (4x CPU) and upright: it runs the four
  builders' checks one after another, plays its own probes, runs the seam and talk tests, and prints
  one table (item | pass/fail | evidence). On the merged head all 55 rows pass: the four
  decisions (publishing is the orchestrator's), the 45 items and seven seams; the builders' checks
  pass whole on this build (r16_base 81/81, r16_bosses 129/129, r16_talk 155/155, r16_screens
  154/154).
- **Every check in the brief** on the merged head, one heavy script at a time: all green, except
  ui3_check 56/70 (exactly the 14 that failed in Version 11) and three timing-sensitive scripts
  that failed once under load in the batch and pass alone (minds_play; polish_check's upright
  4x-CPU frame rate; verify_b item 15, where Bram was not finished in time and the script then
  stopped: 80/80 alone). The Hollow Stag's move out of the vale brings blood_check (74/74),
  verify_b (80/80) and r14b_story (386/386) back to Version 12's marks.
- **The final merge** (after the two verifiers, §41.5 and §41.6). `r16/verify-a`, then
  `r16/verify-b`, merged; they met only here (both wrote §41.5: verifier A's keeps it, verifier
  B's is §41.6). Their work meets in one place, proved by a test in `tests/r16_merge.test.mjs`
  that fails with A merged and B not: the author's Antigravity save (Harvest its only weave)
  brought from `localhost:5173` comes over without the API key and continues with Spark on slot 1,
  the pact holding. Two old checks failed for one reason, which verifier A saw and this merge
  traced: each commits a killing in an early step and plays later steps as if its news had
  settled, but the news reaches Lyra by meeting or the bell at no fixed moment, and landing in a
  later step it broke that step (talk_check 7: she heard during her farewell, cut you off and
  walked away, the letter left on the table; talk_check 5: the village's "Lyra has gone" news
  took 7.8 off Hobb's bow; v12_ui_check sideways: she bound you and ran while the step swung at
  her). The game does what §29 says each time; the checks now deliver the news right after the
  killing's own step. stats_check's Varek item (level 15, the scripted hand by keys and mouse) is
  as round 15 left it: the hand sometimes falls to his slams before a quarter of him is gone
  (on this head in 3 runs of 9; on `09f75ad` in 0 of 3; his numbers and the sword's unchanged since).
  `scripts/people_check.mjs` read Pip's chips without the chat having turned to him (it turns
  only to someone in earshot and otherwise keeps the last person's chips), so it judged an
  adult's chips on the sideways phone and Bram's elsewhere; it now brings Pip beside you and
  counts only when the chat is his (the game was right: he is never asked along). On the final
  head: npm test 1514/1514; every check in the brief green, ui3_check 56/70 (exactly the 14 that
  failed in Version 11; two of Version 11's 16 now pass); minds_play and soul_check (a 4x-CPU
  frame rate) pass alone; stats_check was 101/102 in three whole runs (twice the scripted hand
  and Varek, above; once the sideways 4x-CPU lanes, 7 of 8 points) and 102/102 in a fourth, its
  computer part alone passing three runs of three and its sideways part alone 34/34 (the lanes
  8 of 8 in 13.8 s);
  r16_story 55/55 rows (r16_base 81/81, r16_bosses 129/129, r16_talk 155/155, r16_screens
  154/154); people_check 179/179.

### 41.1 Base

- **The lost docs** [21, part 1]. §40 is whole again under one numbering (the item's number:
  §40.1–40.14), with the people and shop builders' work written up and Antigravity's work as it
  stands (§40.15); the code comments that cite §40 follow it. IMPACT and LORE got their round-15
  rows and edits back. Stale lines are corrected or carry a TODO naming the builder who changes
  that behaviour.
- **Harvest is gone** (the author: "i told it to remove the harvest spell"). Its shape, soul body
  and tether, Spellbook entry, icon, sound, plant time, pact gift, the soul channels it ran inside
  the Unkindling, their effects, the Spellbook's "incompatible" rules made for it and its tests
  are removed (each file only Harvest touched is back to the round-15 merge). The pact gives what
  Version 12 gave (`PACT_GIFTS`). The Unkindling stays the game's one soul-taking spell. With it
  close scan items 3, 17, 32, 33 and the Harvest halves of 2 and 31.
  - **Saves.** `magic.deserialize` drops a retired shape (`RETIRED_SHAPES`, `retiredIn`) from the
    unlocked parts, the hotbar, practice drafts, the trial's slots and its source note: the slot
    comes up empty and one quiet line says "Harvest is no longer part of the Weave; it has left
    your Spellbook." A Version 12 pact save loads as it always did. Lyra's saved knowledge drops
    `soul_harvest_lore` even if she reworded it (`RETIRED_LORE`).
- **Leech never stun-locks a boss** [2]. Draining still staggers (the author's ask to
  Antigravity). An ordinary foe reels 0.78 s a drink. A boss or super-armoured foe shows a short
  stagger (`LEECH_STAGGER_BOSS` 0.5 s asked, about a fifth of a second after `CC_BOSS`), never
  renewed while it lasts and never inside the 1.6 s stagger immunity (no `ignoreImmunity` on
  them). The scan's probe, a level-7 weaver spamming a Leech bolt on full mana for 60 s: 89–100%
  disabled before, about 8% now on all eight bosses; a held Leech beam 4–9%; in the browser (the
  Mother of Slimes, 10 s, held beam or tapped bolt) see `scripts/r16_base_check.mjs`. They keep
  attacking. (A first cut at 0.7 s measured 11–14% in the sim and 16% in the browser with a held
  beam: too near the bound.)
- **Practice frightens nobody** [31]. `onSeenDarkMagic` is the one "seen dark magic" reaction
  (the Unkindling's `onTaken` uses it for prey seen taken) and does nothing while "Try all magic"
  is on, nor for a training dummy or any prop (`practiceOrStraw`).
- **Nobody knows the Unkindling by name on day one** [5]. `soul_harvest_lore` (Lyra and
  Aveline knew "a forbidden working… the Chapel forbids it") is deleted; no story entry names the
  Unkindling (LORE: "Nobody in Hearthvale has heard of it"). Offline Lyra asked "What is the
  Unkindling?" in a new game does not know it, as in Version 12.
- **dark_suspicion in canon words** [5, 40]. Known dark magic makes you dangerous, not a
  criminal: nothing "forbidden", nobody "fled in terror"; witnesses know, fear you and step back,
  and the day's line says "Dark magic, they call it: dangerous, not a crime." What they saw is
  named properly (`darkTargetOf`): a creature by its kind ("a wolf"), a person by name, nothing as
  nothing ("what you did with your bare hand"); a save that wrote "the air" or "bram ironhand"
  reads right. A person taken is the murder code's own witnesses (`src/murder/unkindled.js`),
  never this as well, and one sight reacts once (`ch.darkSeen`, 6 s a witness).
- **The magic tests skip nothing** [38, magic half]. `magic_fx`, `magic_combos` and `prices`
  are back to the round-15 merge: every shape takes every essence, so no pair can be skipped.
- Tests: `tests/r16_base.test.mjs` (15; 13 fail on `09f75ad`, two are guards). Browser:
  `scripts/r16_base_check.mjs` (81 checks on 1280x720, 844x390 at 4x CPU, 667x375 and 390x844;
  `--root` plays the unfixed build, where 34 of them fail). The scan's own probes, re-run: Harvest
  in practice kills Bram (`harvest_trial`), the cat, a hen and a skeleton (`harvest_harmless`)
  and holds bosses 48–53% (`harvest_boss`) before; after, Harvest does not compile and nothing
  happens. Practice at the dummy (`trial_dummy_fear`): Bram and Elda flee, "forbidden… fled in
  terror" before; nobody after. Lyra's day-one knowledge (`lore_lyra2`): "A forbidden working…"
  before; "I don't know much about unkindling" after. The witness words (`dark_words`): "the
  air" and "bram ironhand" before; nothing seen, and a person left to the murder code, after.
- **Checks at the base's head**, each failing one re-run alone. Green: npm test (1430), build,
  smoke (both), playtest, cutscene, fight and murder shots, world, home_ui, death, seams_play
  86/86, talk, society, followup, stats 102/102, base, v12_saves 36/36 (with
  `V12_OLD_BUILDS` set, as the scan's first run needed), v12_ui, polish 101/101, power 51/51,
  shop_mission 277/277, minds_play, r16_base 81/81. As the scan found them on `09f75ad`, the
  same items, left to the builders: controls 86/87, verify_a 153/155, hands 68/70 (screens:
  right click, the sideways roll), menu 189/195 and phone 6 of 1327 (screens: Notices), party
  134/137 (screens: Pip; its "Bram fights" item is flaky in Version 12 too), r14b_story
  369/386 and verify_b 75/80 (screens: the killing scene, the shop's box, the odds, Pip's line;
  bosses: the stag), ui3 56/70 (all failed in Version 11). soul_check alone 164/164; under load
  163/164 (the 4x-CPU frame rate of the hold, as on the scan's first run; the code it draws is
  the round-15 merge's unchanged).
  blood_check 70/74 on the computer is the Hollow Stag alone: the meadow scene draws it into a
  fight and the player falls (its boss bar in the screenshots); with only the stag removed after
  `newGame` the same build passes 74/74 (bosses, scan #4). soul_check itself is fragile (screens,
  check scripts): a run whose bandit or Bram breaks free (the Unkindling's odds, 91% and 90%,
  the same on `09f75ad`) fails the steps after it, and Bram's stops the script with a TypeError
  at `soul_check.mjs:370`; step 12 holds without checking the dark hand was found (one upright
  run held nothing and Hobb saw nothing). minds_play passes alone (twice); two runs had Talk pick
  Garrick, wandering by, beside Elda (no chip for her in the To row), which the base does not
  touch.

### 41.2 Bosses

The scan's boss items, and the three bosses Antigravity added built like the first five.
Tests: `tests/r16_bosses.test.mjs` (25). Browser: `scripts/r16_bosses_check.mjs` (1280x720 keys
and mouse, 844x390 at 4x CPU, 667x375 and 390x844 with taps). Evidence and the scan's probes,
re-run before and after: the bosses builder's scratchpad (`evidence/`).

- **The Mother of Slimes leaps water** [12] (`src/bosses/ai_mother.js`). Her hop moved her
  with the walker's collision, so a pool stopped her mid-leap and she hopped in place forever.
  In the air she now passes over water (a flying body, `map.isSolidTile`, for the move only);
  walls, cliffs and trunks still stop her. The marked circle is moved before she leaps to the
  nearest dry spot inside her arena (`landingSpot`, `dryAt`: her own footprint), so it never
  lies; a leap cut short over water comes down on the nearest dry ground (`settleDry`).
- **No boss drop lies in water** [11] (`src/bosses/shard.js` `dryGroundNear`). The Lake's
  Hum's price shard dropped where she sank, never asking her `shardSpot`; now
  `progression/index.js` asks it, like her gear and glyphs. And at the root: a glyph-shard whose
  pop ends over water or in a wall floats to the nearest dry, open ground (70 px/s), so every
  boss, every rise spot and the reload's re-dropped shards are covered; boss gear is laid on dry
  ground (`gear.js` `bossDrop`). Tested for all eight, killed at home and over the wettest point
  of their arena.
- **Lyra remembers only what she saw** [13] (`src/bosses/manager.js`). The fight keeps Lyra's
  own part apart from the companion role: `lyraSelf` (her own verdict when she holds it),
  `lyraSaw` (she came within `LYRA_THERE` 170 px of the arena's edge, sampled every step),
  `lyraHit` (her own blows on the boss, from the `damage` event). She keeps "The stranger beat
  X. I watched." only if she was there, "We beat X together." only if she joined or struck it;
  Bram fighting at your side is not Lyra fighting. `lyraSay` speaks only within `LYRA_EARSHOT`
  (300 px of the stranger), never when she is down, dead or gone.
- **The great ones of the wider world** [4, 35, 44]. The vale is Version 12's again, tile for
  tile (ground and ground details; fingerprint `362002c3` on `c484794` and here) and every tree
  back; `worldgen.js` places only the vale's trail signs. `wilds_layout.js` `BOSS_SITES` puts
  the Hollow Stag in **the Rime Hollow** (38,−126: high deep Whisperwood, west off the Crown
  path below the treeline), the Thundercrown on **Bell Hill** (224,−44: pines east of the
  Owlsend track) and the Iron Shepherd at **the Broken Fold** (230,100: the east end of the far
  fields). Each lies at the end of its own dead-end track (`rime_track`, `bell_track`,
  `fold_track`, from a road at a warning post), 22 tiles or more from any other road, in a
  clearing wider than its fight (13 × 12 tiles, so a knock-back never lands you in the wood),
  with no water in it. `wilds.js` `bossSites` carves them, their props (the bell's ring of
  stones, the broken waystone) and their warning posts (`post_<place>`, reading one marks the
  boss), and places the trail signs that stand outside the vale. Three new places
  (`rime_hollow`, `bell_hill`, `broken_fold`, `WILDS_INFO`).
  - **A warning before an arena** (`manager.js` `warnApproach`, a boss's `def.warn`): 9 tiles
    before the arena's edge a toast gives its name, the level it is meant for and yours ("Ahead:
    the Hollow Stag, a fight for level 8. You are level 2. Turn back, or step into the clearing
    only if you mean it."), once per approach (again only after you leave 24 tiles past it);
    Lyra, when with you and you are not ready, says so (`LYRA_BOSS_LINES.warn`); event
    `boss_warned { id, level, playerLevel }`. The post at the road and the trail's signs come
    first; seeing the arena marks it on the map (§32.4).
  - **No errand leads into one** (`missions/system.js` `inBossArena`): nothing an errand
    spawns stands in a waiting boss's arena or within two tiles of its edge; the meadow's night
    errands no longer have a stag at the end of the path.
  - **Saves**: objects are known by position, and an old save's state for a tree that does not
    exist is skipped (`objects.deserialize`); the Antigravity build's cut trees stand again. A
    stranger saved where a tree grew back is stood up beside it (`manager.afterLoad` `unwedge`).
    A boss beaten in an Antigravity save stays beaten, and an unclaimed shard comes back at its
    new arena.
- **Built like the first five** [18, 34]. Each has a trail with signs and tellers, a map mark,
  its own sting key (`sting.js` ROOTS 54, 49, 45: no boss falls back to 50), `BOSS_REWARDS`,
  `BOSS_NAMES` and `BOSS_PLACES` entries, a mission that points at it, offered at its level by
  someone who would know (Hess's *The White Stag* at level 8, Garrick's *The Bell on the Hill* at
  10, Bram's *Iron in the Fields* at 11; `requires.level`), voiced intros and Lyra's join,
  decline, win and warn lines. **Rewards of their own** that no mission and no other boss gives:
  no glyph-shard (they used to drop Frost/Pierce, Storm/Homing and Iron/Echo, every one an
  errand's), but a price and gear each:
  - **Rime** (the stag): +30% speed (of your normal pace) and +8% dodge for 15 s; no health
    comes back and your casts are 20% slower for 1 min. The **Rimeheart Cloak**.
  - **Toll** (the Thundercrown): +40% of your weave power and casts 25% faster for 12 s; weaves
    cost 50% more mana for 30 s. The **Bell Clapper** (charm).
  - **Ironbound** (the Iron Shepherd): +60% of your armor and nothing staggers you for 30 s;
    25% slower on your feet and 20% slower swings for 30 s. **The Shepherd's Halberd**.
  Prices run the default runtime (gain and cost both from the cast; nothing new saved); each
  has its mark (`faces_art.js` snowflake, bell, anvil), hint and weight for Lyra.
  `scripts/price_sim.mjs`: Toll +14% at 15 s and +15% at 60 s with no fall (Glass +6%, down at
  41 s); Rime and Ironbound are defensive (no damage change, as Lastlight). Rime's +30% speed is
  a whole share of the normal pace (22.8 px/s): stacked on everything `stats_check.mjs` stacks
  (225.7 px/s) it comes to about 248.5, under the 260 px/s safety clamp.
- **The stag's win line fits any season** [41]: "The cold's going out of the air. That was
  never the weather's frost."
- **Canon** [5, Iron Shepherd half]: the Iron Shepherd is forgesung Lanternwright iron keeping
  a broken waystone, and "no road-warden: road-wardens were people"; the storm-bells are
  Lanternwright bells that catch the thunder. The lore entries are known by the people who would
  know (no longer by everyone), and `old_wardens` takes its clues from Garrick, Bram and Hess.
  LORE §13 "The great ones of the wider world", §10, §9.12.
- **Measured to round 15's standard** [A8] (`scripts/stats_sim.mjs --only power-bosses`, the
  round-15 method: solo, a good build with three potions, at the meant level and at 15).
  Why the scan's robot could not hurt two of them: the Thundercrown circled 78 px out, beyond
  any sword, and chained its strokes; the Iron Shepherd chained sweep (1.2 s), slam and rush
  with no gap, so a blade in reach always stood in the next cone; and the robot, backing off to
  a weave's distance, left the arena, the fight was lost as "walked away", the boss went home
  whole and the robot idled out the run. Now the bell hangs still while it rings out after each
  stroke (1.1–1.4 s), circles at 56 px, attack 21 → 16; the Shepherd's sweep waits 2.6 s and it
  plants its feet 0.7–1.0 s after every blow; the robot walks back inside. At level 15: the stag
  190 s (sword) / 113 s (weave), the Thundercrown 2/3 ~93 s (weave; a sword cannot finish it,
  as the Lake's Hum), the Shepherd 2/3 ~224 s / 112 s; the first five 110–217 s. At the meant
  level all three are as hard as Varek, the Mother and the Lake (a good build falls, leaving
  the boss a tenth to a half).
- **Voices**: the three intros are spoken (8 clips, `assets/voice/`, the author's method:
  Chatterbox on her references, three seeds, the Whisper pick, the FX chain, −16 LUFS). Two are
  flagged by Whisper only for spelling: "rime" heard "rhyme", "road-warden" heard
  "roadwarden".

### 41.3 Talk

The talk builder: how the game asks Claude, what it says when Claude does not answer, and
what the minds make of plain words. Tests: `tests/r16_talk.test.mjs` (20, all failing on the
base `ee8eda4`), `tests/brain.test.mjs` (the request); the check `scripts/r16_talk_check.mjs`
plays the author's msg9 lines on the computer and the three phone screens.

- **Your own key works again [6, 38].** Antigravity forced one tool (`tool_choice`) on every
  request; current models refuse that with a 400, so with Version 12's saved settings every
  message fell to the offline mind under a grey notice of raw JSON that blamed the model name.
  The call is Version 12's again (§13: its library, structured output through
  `output_config.format`), with effort, fallbacks and the format sent only where the Models API
  lists them for the model, so the one request suits every current model. The model is
  automatic unless the player types one: the newest the key may use, of the family of the
  untouched default string (read from the string at run time; no model name is written
  anywhere), the string itself when the list cannot be read, kept for the session. Settings
  saved before this round (no `settingsRev` marker, never judged by a model's name) go back to
  automatic. `tests/brain.test.mjs` tests the request against a stand-in that answers as the
  API documents (`tests/standin_claude_api.mjs`: the 400 for a forced tool, effort and format
  only where listed, the fallback beta).
- **One try, 25 seconds [27].** The key's client has `maxRetries: 0` and a 25 s timeout, and
  both paths (key and claude.ai's `sample`) run under one deadline (`withDeadline`,
  `CALL_LIMIT_MS`): past it the call fails as `timeout` and the offline mind answers with the
  notice "Claude took longer than 25 seconds". Villagers keep their own 25 s as before. (Changed
  after Version 13, §41.7: a key 60 s, claude.ai's deeper tier 90 s, villagers as their provider.)
- **"Model not allowed" is its own thing [28].** A 403 (or a 404 naming the model) is
  `model_denied`: it blocks only that model for that key, never the key; typing another model
  clears it at once; automatic skips the refused model and takes the next newest.
- **The offline mark [7].** `brain.status()` says `offline` and why (`offlineReason`: chosen,
  starting, withheld, not on claude.ai, no key, key or model refused; or the last call's failure)
  with one sentence for each (`OFFLINE_WORDS`). While no AI answers, the chat header shows an
  amber "offline" mark beside the name (under it on a narrow header) and the first reply of each
  run of offline answers carries an "offline mind" mark; both open Settings → Minds. The header's
  label never says Claude while the offline mind answers. A villager's (or the tempter's)
  failed call gives the same notice as Lyra's, in their thread, and the same marks
  (`brain.noteFailure`, `village.noteOffline/takeOffline`); a call that succeeds clears it.
- **Said aloud beside Lyra [8].** "Someone hears you. Nobody answers." is said only when nobody
  will: when Lyra is to answer, her answer comes in its place.
- **The tempter takes a plain yes [9].** After his offer (made in his first chat line unless the
  player already names before or after), "yes", "I agree", "agreed", "fine", "yes please" and
  asking for his power ("teach me the spell", "give me the power") are consent; "before"/"now"
  or "after"/"later" answer his "Choose."; consent without a when makes him ask now or after.
  His choices are chips in his chat (`villain.chatChips`), and each chip reads the same way.
  With Claude his reply carries `accepts` ("before", "after", "yes" or null): the game seals
  exactly what it says, and a reply that claims a bargain the game did not seal is not used.
  Words about the children never seal anything; the pact's gifts and the way out (§13c) are as
  before.
- **"Spare you" [24].** A threat only with a condition: "hear me and I'll spare you", "kneel
  and I'll spare your life", "I'll spare you if…", "…unless", "or else". "Don't worry, I'll
  spare you" and "I'll spare you the details" cost nothing.
- **Plain questions offline [25].** Villagers answer "What is your name?" with their name, and
  "Where is the smithy / chapel / …?" with the way from where they stand, from the places the
  village knows (`wayTo`: just, a short walk or a fair walk, and the compass way).
- **Threatened, offline Lyra answers in her own voice [26]** (`social.threat`, lines
  `threat_1`/`threat_2`): never a threat back; it costs trust and she remembers it.
- **Overheard words [29]** go to each villager's own list of the last four
  (`youOf(v).overheard`, `addOverheard`), never the eight notes about the player; their brief
  shows them apart ("Heard aloud nearby lately"). Lyra keeps at most two of one crowd's answers
  and eight overheard memories in all. A save from before moves its overheard notes to the list.
- **One forgiveness rule in a boss fight [15, 16]** (§16.2a, `src/ai/boss_forgive.js`): the first
  two stray sword hits near the boss are accidents for Lyra and for any grown companion; more
  blows count as §16.2 says. Hit eight times on purpose in a boss fight, Lyra defends herself
  and it goes on her ledger, as in Version 12; a villager companion forgives two and leaves at
  the third.
- **The key panel [37, talk half]** says the key is kept in this browser for this address only
  (the address shown), and that another page served from the same address could read it. The
  model field is empty for Automatic.

Hunks outside the talk builder's files, for the merge: `src/story/tempter_data.js` (consent
words, `askWhen`, the claim guard, one rule line), `src/styles/talk.css` (the offline marks),
`tests/standin_claude_api.mjs` (new), `src/ai/boss_forgive.js` (new).

### 41.4 Screens and tools

- **Notices: a bell in the corner, never the menu** [1, 19, 42] (the author: "A bell button with
  a label in the corner, removed from the Menu. H works the same way."; §24). The HUD's corner
  holds a bell of its own (`icons.js` `bell`, never the mission line's scroll) with the word
  "Notices" under it on every screen, `aria-label` "Notices". The Menu lists no Notices, so its
  grid fits again at 667x375 (no word cut). H opens or closes it on a computer, from the
  capture-phase key listener (`ui.onNoticesKey`), only when nothing else is open and **never
  while you are down**: then the listener does nothing at all — no `preventDefault`, no
  `stopPropagation` — so H reaches the fall's own screen (`death_view.js`) and calls for help, and
  E calls too, exactly as in Version 12 (measured on all three screens against `c484794`: the same
  calls, the same 3 s between them, the countdown running under H and frozen under Esc's Menu).
  `openNotices()` refuses while down (`notices.noticesAllowed`: not playing, `player.downed` or
  `survival.isFallen`), the bell steps aside (`.player-down .hud-notices`), and Notices open when
  you fall closes (the `fallen` event, and the step loop). Notices does not pause the world: a
  glance, like the chat and Hearthvale today; its list grows and its times stay fresh while open.
- **Notices keep game time, and are saved** [22] (`src/ui/notices.js`). Each notice is stamped with
  the game clock (`clock.t`); the panel shows the hour ("7:42 PM", "Day 3, 7:42 PM" when not
  today) and how long ago in game time ("just now", "12 min ago", "3 h ago", "yesterday", "4 days
  ago"), refreshed twice a second while open (`panel.tick` from `ui.update`); a keyed notice that
  grows ("+2 Wood") is one entry with its latest words. The last 50 are saved with the game as a
  plugin of their own (`notices`, registered by the UI: `plugins.notices`); a new game starts with
  none, a save from before loads to an empty log. Its look is in the stylesheet (`.notices-list`,
  `.notice-row`…; no inline style).
- **A phone's notices wait less** [23] (`toast.js` `lifeOf`). A phone shows one notice at a time.
  Alone, a notice keeps Antigravity's longer life (5.5 / 7 / 8 s, the author's "notices vanish too
  fast"); with others waiting behind it, it keeps Version 12's (3.6 / 5 / 6 s, `LIFE_WAITING`). Five
  at once: the last is on screen after about 13 s (19 s before, 13 in Version 12). The computer,
  four at a time, is unchanged. Every notice is in Notices besides.
- **Right click, and its mark, gone** [14, 45]. The hotbar's small-mouse mark (`hb-rmb`) and its
  CSS are removed; How to play and the tutorial say a weave is cast by its number key or a click
  on its slot (`content.js` CONTROLS, `coach.js`). **The chosen weave is the gamepad's alone**: RT
  casts it, LT / RB move it (its name shows over the bar a moment). On mouse and keys nothing casts
  a choice, so the wheel, Q and R choose nothing (`weaving.js` listens to slot_prev / slot_next only
  from a gamepad and drains the wheel; the wheel still moves a lock-on). Why: a mark that moved
  with nothing to cast it misled, which is the confusion the author reported; a pad has one
  trigger for many weaves and needs the choice. How to play gives the charge's real cost: "up to
  two and a half times the mana (three times with the Charge twist)".
- **Give a notice back at the board** [30] (`missions_view.js`). The board lists the notices you
  took under "You took these", each with "Give it back": the journal's own set-aside
  (`abandonMission`, one in-game confirm), and it goes back up as pinned. LORE: a notice you cannot
  do goes back on the board, owned.
- **A body found in your arms stays where it fell** [10] (`murder.js`, the `set_down` handler). A
  body found while you carry it (a villager seeing the carry, or the watch's alarm for a kill seen
  before) is marked found and dropped; its record now follows that drop whatever the state, so a
  reload puts it there, not back in its bed. `tests/r16_screens.test.mjs` covers both routes.
- **No lock-on over the killing scene** [43] (`finishers.js`, lock-on only). The scene puts aside
  the lock (its corners and the name and bar over a head) when it starts, lets go any lock taken
  during it, and gives the old one back when it ends, if it can still be held (never the dead).
- **play.bat and the server** [20, 36, 37]. `play.bat` builds first (`node scripts\build.mjs`,
  installing the build tools with npm the first time), stops with a plain message and waits if the
  build fails (no old copy ever starts), serves the game on its own port **41763**
  (`serve.GAME_PORT`: the browser keeps saves, settings and an API key per address, and 5173 is
  Vite's common default) to this computer only, and opens `http://127.0.0.1:41763/dist/` once the
  server is up (`serve.mjs --open`). A busy port says so and waits ("Hearthlight may already be
  open in another window"), exit code 2. `scripts/serve.mjs` listens on 127.0.0.1 only, refuses any
  hidden path part (`.git`, `.env`, `%2egit`), and checks the folder properly (`file === root ||
  file.startsWith(root + path.sep)`, `resolveServed`). `npm run dev` is the same script on 5173,
  with 0bf880f's Windows entry check kept. `.gitattributes` gives `*.bat` CRLF endings (cmd.exe's
  label search). A game played at `localhost:5173` keeps its save there: the new address starts
  fresh. The key panel's "kept for this address" is the talk builder's (§41.3).
- **Out-of-date checks** [39], each keeping its meaning: controls_check, verify_a 27 and hands_check
  desk 6 ask that the right button casts nothing and leaves no aim, and controls_check that the
  wheel and Q choose nothing on keys; party_check asks that Pip's People page offers no invite and
  says he is a child; r14b_story and verify_b wait out the 2.6 s killing scene before the next step
  (items 1 and 14), count an element laid out as `display: contents` as shown when its children are
  (the shop, items 5 and 21), and let a prey that breaks free go and try another (item 26); phone_
  check admits the bell; menu_check is unchanged (it already forbids a menu item the HUD shows).
  **Explained**: hands_check "side-4x roll breaks a held charge" — the full charge just before
  spends the mana and the page's 100 ms refill timer starves under a throttled, loaded CPU, so the
  press was refused for mana (reproduced at 12x: reason `mana`); the script fills it before the
  press. verify_b "No. Not a child." on phones — Lyra's killing scene was still pinning the player
  at her body when the script went to Pip (People opened straight from the script pauses the
  scene; on the computer Tab and its wait let it end), so the sword press only skipped the scene.
  soul_check is hardened as the base asked (§41.1): a prey that breaks free is retried (up to four
  times), a phone's dark hand is waited for, and a Bram who broke free no longer stops the script.
  What still fails, with the stag removed after `newGame` passes (scratch copies, not kept): blood
  "a weave build's finisher is the bolt", verify_b 11 "she keeps away" (×3, 27/27 without it) and
  r14b_story 14 "a finisher plays" (×3, 18/18 without it) — the Hollow Stag in South Meadow,
  bosses' scan #4.
- Tests: `tests/r16_screens.test.mjs` (18, every one fails on the base `ee8eda4`). Browser:
  `scripts/r16_screens_check.mjs` (hud, menu, notices, down, save, burst, rmb, board, carry, lock on
  1280x720, 844x390 at 4x CPU, 667x375 and 390x844; `--root` plays another build).

### 41.5 Verification A

An independent verifier replayed, on the merged head (`d5c9e69`), the scan's own probes for
items 1, 6–10, 14, 19, 20, 22–30, 36, 37, 39, 42, 43, 45 and decision 3, then played each the
way the author would hit it on 1280x720 (keys and mouse) and 844x390, 667x375, 390x844 (taps and
the stick), with round 15's people work besides (A1 shops, A2 faces, A4 wary distance, A5 trees,
A6 the aim highlight, A12 People). What it found still wrong, each fixed at the root with a test
in `tests/r16_verify_a.test.mjs` that failed before the fix:

- **A voice muffled by trees spoke of walls.** Since round 15 a wood muffles a voice (§40.5);
  said aloud in the Whisperwood with the only hearer behind two trees, the chat still said
  Version 12's "Somewhere behind the walls, someone may have heard a voice." `village.sayAloud`
  now gives each muffled hearer what muffled it (`through`: a wall, else trees), and
  `chat.muffledWords` says "among the trees", "behind the walls", or "out of sight" for both.
- **Walking alone, the empty slot said "Tap" on the computer.** It reads "Click (or Tab) to ask
  someone along" there (`hud.emptySlotHint`); a phone folds the card to its empty frame, named
  for screen readers.
- **Bram gave the way to his own smithy as if it were someone else's** (#25). `wayTo` says
  "That's mine." for a villager's own home or workplace.
- **A game played at the old address was out of reach** (#20, #37). The browser keeps a game
  per address; round 16's play.bat opens `http://127.0.0.1:41763/dist/`, so the author's game
  from Antigravity's play.bat (`http://localhost:5173`) showed no Continue. On the game's own
  address with no save, the title offers "Bring your game from localhost:5173": while play.bat
  runs, its server answers on 5173 with one page only (`move-save.html`, `serve.startMoveServer`),
  which posts that address's `hearthlight.` keys, never the API key, to the game's window and
  nowhere else; the game takes them only from that address, only with a save among them, never
  over a save of its own (`src/core/old_address.js`); when a key was kept there, the game says
  it stayed behind and where to enter it again. The save then loads as any older save.
  play.bat says so in two lines. The old address is held only for this: a minute after the page
  is served, or after ten minutes, the port goes back (`npm run dev` may want it).

`scripts/people_check.mjs` plays A2 (every place a face shows, every mood, Lyra's face against
what she saw or never saw), A4 (threats said in the chat, walking at Bram with keys or the stick,
then talking: he keeps four tiles or so and still answers), A5 (said aloud in a wood: the open
listener hears, the one behind trees does not; the line names trees) and A12 (after Lyra leaves,
cuts ties or dies: the empty slot, People's Ask buttons, Bram along with his own face, no child
asked) on the four screens.

### 41.6 Verification B

An independent pass over the merged head (`d5c9e69`) for the base's and the bosses' items, the
Harvest decision, round 15's A3, A7–A11, A13 and A14, and three saves (Version 12, Antigravity's
build, fresh), played on 1280x720 (keys and mouse), 844x390 (4x CPU), 667x375 and 390x844 (taps
and the stick). The scan's own probes were re-run against this branch first; each fix below has a
test in `tests/r16_verify_b.test.mjs` that fails on the merged head.

- **A save whose only weave was Harvest** (the merger's "still weak"). The base dropped the shape
  and left its slot empty, so the author's own Antigravity save (Harvest on slot 1, nothing else)
  continued with four empty slots on the computer and a lone "New" on a phone: a level-9 stranger
  with nothing to cast. `Magic.deserialize` now gives the first slot the retired shape held the
  starting Spark when the bar would otherwise be empty; a bar that still holds another weave, or
  one the player emptied himself, is left as it is. The quiet line still says Harvest left.
- **The scan's probes, re-run on this branch** (each failed on `09f75ad`): Leech on all eight
  bosses at level 7, a bolt on real mana 5–7% disabled, on full mana 7–8% (bound 15%); in the
  browser a held beam 4%, topped up 10%, a tapped bolt 11%. Harvest's probes (practice, the cat,
  hens, a skeleton, bosses, a Version 12 pact save) find no Harvest and nothing happens. Lyra on day
  one: "Never heard of unkindling. Should I have?". The Lake's Hum's price shard on dry ground from
  every rise spot tried, picked up. The Mother leaps her pool. Lyra far away keeps no boss memory;
  Bram fighting is not Lyra fighting. Bram forgives a stray blow in a boss fight; Lyra struck in
  one defends herself, keeps it on her ledger and leaves. The South Meadow path ends in grass on
  the three screens. The vale is Version 12's tile for tile (0 of 19,200 tiles differ; its objects
  differ only by the quarry's tool chest of §40.9). The three tracks touch no water and reach their
  clearings on foot.
- **Walked by real input** (the stick, WASD) up each track at level 1: the warning shows 1.9–2.4 s
  before the fight begins at a walking pace; a player who turns round one second after it shows
  never starts the fight (three screens). The margin is short but enough; the road's post and the
  trail's signs come first.
- **Three saves** (Version 12 with the pact, Antigravity's with Harvest, a fresh one) continued from
  the title by a tap or click on the four screens, cast, walked, saved from the Menu, reloaded and
  continued: position, level, slots, parts, the pact and the Unkindling the same, no page error.

### 41.7 After Version 13: your own key on your computer

The author updated to Version 13, ran play.bat, gave Lyra a message with a key, and got the offline
mind. Antigravity's build had answered with the same key on the same computer. Three things
Version 13 changed on that path, any one of which leaves Lyra offline, and what changed back:

- **The library.** Round 16 (scan #6) went back to Version 12's Anthropic library release, which
  sends the key as an `Authorization` header. It was checked only against a stand-in, never in a
  browser with a real key. Antigravity's build
  loaded an older release, which sends the key as `x-api-key`, and that is the one the author's
  browser has run with a real key. `SDK_URL` now pins that release. The request stays round 16's
  (structured output through `output_config.format`, effort and fallbacks only where the Models API
  lists them, never a forced tool), sent with the older API version that release names. A request
  the API refuses as malformed (400) is asked once more without structured output, effort or beta
  (`plainBody`), and the JSON read from the text the rules ask for; any other refusal is final.
- **The address.** play.bat moved the game to its own port (`127.0.0.1:41763`, scan #37), and the
  key stayed behind at `localhost:5173`. The move now brings the key too, posted to the game's own
  address only and taken only while none is saved here: on the title (with the game, or alone when
  a game is already here) and in Settings → Minds ("Bring my key from localhost:5173", the key
  alone, never a save under a game being played). The key stays out of the game's keys
  (`movableKey`). A key pasted into Settings and left there (the panel closed without Save, or a
  click elsewhere) is saved, as Save would.
- **The time.** Round 16 (scan #27) gave every call 25 s. The model a key picks thinks before it
  writes, and so does claude.ai's deeper tier; on the game's long prompt that can take most of a
  minute. `callLimitMs`: claude.ai quick 25 s, deeper 90 s, a key 60 s; the village waits as long as
  its provider. The notice says only that Claude took too long.

Proven in a browser (Chromium) against play.bat's own server: a key kept at `localhost:5173`, a game
already started at the new address; Settings → Minds brought the key; Lyra's message reached
api.anthropic.com with the key in `x-api-key` and no `Authorization` header (a made-up key, so the
API answered "invalid x-api-key", which shows the key arrived, and the game said the key was not
accepted, not that there was none); a key pasted and the panel closed was kept. Not proven here: a
live answer with the author's own key. Tests: `tests/r16_keyfix.test.mjs`, the updated #27 and #37
tests, `scripts/r16_talk_check.mjs` (its hang item now waits the key's 60 s).

Checked again (an adversarial pass): the real 0.39 library, run against a recording stand-in
server, sends `x-api-key`, API version 2023-06-01, `fallbacks` in the body with the beta as a
header, `output_config` untouched, and lists models with `{limit: 100}`; only a 400 (or a 404 not
naming the model) is asked again, once, never after an abort, all inside the one 60 s limit. Four
seams of the move were wrong and are fixed: the title's button lost its icon when its label became
"Bring your API key"; a game here and no key at the old address was told "a game is already saved
here, and so is a key"; an old address keeping nothing posted nothing, so after 12 s a player
already running play.bat was told to start play.bat (the move page now posts an empty move to the
game's own address, and the game says nothing is kept there at once); the move was offered at
`localhost:41763`, where the move page never posts (it is offered at `127.0.0.1:41763` only). And a
key typed then Forget pressed was saved by the field's change a moment before Forget threw it
away, leaving "API key saved" as the last word: a press on Forget now keeps the focus in the field.
Tests: the "§41.7 verify" tests in `tests/r16_keyfix.test.mjs`.

Two more from that pass. An account with no credit left answers every request with a 400 ("credit
balance is too low"): it was asked again and shown as "Claude didn't accept how the game asked",
hiding the real reason. It now has its own code, `no_credit`, and words ("your Anthropic account has
no credit left for this key"), and is never asked again; the key is not blocked, so it works as soon
as credit is added. And a player with a game here who never had a key saw "Bring your API key" on
every title: once the old address answers that it keeps no key, the title stops offering it
(`hearthlight.oldaddress.nokey`; Settings → Minds still offers it).


After this, the author updated and still saw the offline mind. Compared line by line with
Antigravity's build, the one that answered with this key, four more differences on the key's path,
now made the same as Antigravity's:

- **The model.** Automatic picked the newest model of the default's family; that model always
  thinks before it writes, which is slower and spends `max_tokens` on thinking (with Lyra's 2048
  and a villager's 900, often all of it, leaving no reply). Automatic now asks the game's default
  model first (the pre-existing default string, the model Antigravity's build asked; matched by its
  alias or its dated id in the Models API, `isDefaultModel`), and the newest of its family only when
  this key may not use it (refused, or not listed for the key). A key's calls never cap the answer
  below `KEY_MIN_TOKENS` (4096; only what is used is paid for).
- **The request.** The default model is asked exactly as Antigravity's build asked it, the one way
  the author's key has answered: the rules as a plain system string and the reply forced through
  one `reply` tool (`requestBody({ shape: 'tool' })`, its input read by `replyJson`). Every other
  model keeps round 16's structured output, never a forced tool. The plain second ask strips the
  tool too.
- **Retries and time.** Antigravity's client kept the SDK's own two retries for a busy or
  overloaded moment; round 16 had none, so one overloaded answer was the offline mind. The key's
  client has them again (`maxRetries: 2`), all inside one 90 s limit (`KEY_CALL_LIMIT_MS`).
- **The offline mark.** A background call the player did not ask for (ambient talk, the night)
  that failed set the shared offline state, so the chat said offline while Lyra herself was being
  answered. Only what the player asked for, and Lyra's own replies, set it now
  (`brain.noteFailure`).

And the game says what is wrong without anyone having to guess: Settings → Minds → "Test key" sends
one tiny request down the very same path and shows the result in plain words ("Your key works:
Claude answered in 2.1 s", or the offline reason with Anthropic's own words and status, e.g.
"invalid x-api-key (401)"); the key is never in it; inside claude.ai it says keys do not work there.
Proven in Chromium against play.bat's server, with the real older library: the test key reached the
API and the test showed its words; against a stand-in answering as the API does, Lyra spoke Claude's
words with no offline mark, the request to the default model carried the forced tool, the plain
system string and the key in `x-api-key`. Tests: `tests/r16_keyfix.test.mjs`.

IMPACT: Claude online/offline (the library, the request's second ask, the limits, the notice);
saves (the key's move between addresses; no save format change); devices (the computer: play.bat's
addresses; claude.ai never uses a key; phones only through claude.ai's tiers, whose deeper one now
waits longer). Not touched: builds, terrain, places, characters, states, day/night, story.

## 42. Round 17: power (the author: "put the idea of choosing some card in Hearthlight, and double the health and damage and resistance of everything; make it so if the health of the boss is lower than 15% I can take their souls")

Step 1 of two (the author's decision): the cards, the doubled foes and the boss souls. The
learning foes come in a later round, after the author has played this. Plugin slot
`src/core/plugins/power.js` (`cards` saved as `plugins.cards`, `souls` as `plugins.souls`, and
`installPower`); save version 2.

### 42.1 Twice as strong foes (`src/core/foe_power.js`)

One multiplier, `FOE_POWER { health: 2, damage: 2, armor: 2, resist: 2 }` (`tuneFoePower` for
sims and tests only). **Who**: `isFoe` — every boss, and every creature that can fight (a species
with `atk > 0`, nobody's pet, not a village animal): slimes, wolves, boars, bats, skeletons,
bandits, archers, the old chief, and every boss's adds. Never the player, Lyra, a villager, a
guard, a companion, the tempter, hens, the cat, deer or rabbits. **Where**: `empower` in the
Creature and Boss constructors (health and armour; a mission's `toughen` and a boss's add
`hpMul` multiply on top); `combat.damage` multiplies a foe hitter's blow by `foeDamageMul` (so a
bite, an arrow, a boss's slam, a hazard and a status tick it set all count); `status.apply`
shortens every status on a foe by `foeStatusMul` (1/resist: a stun, a burn, Leech's stagger);
`combat.resistMul` halves what a resisted damage type lets through (`foeTypeResist`: Varek's fire
0.5 → 0.25; a weakness stays a weakness). The blow cap (3% of health) and the guard (4%) follow
the doubled health. Creatures are not saved and bosses rebuild from `defs.js`: nothing migrates.

**Measured** (`node scripts/stats_sim.mjs --only foes,boss-hits [--foe-power 1]`,
`node scripts/r17_early_sim.mjs`, `--only power-bosses`, `--only cards-bosses`; numbers in
`reports/r17_power.md`): a level-1 sword needs 5/10/15/19 blows for a slime, a wolf, a bandit and
a skeleton (was 3/5/6/6); a wolf drops a level-1 stranger in 5 bites (was 10). The early duels a
person's hand plays (a quarter second late, 60% of tells read) are all still won, about twice as
long, with less health left (a level-1 bandit: 55% left, was 88%). Bosses: the round-15 bot
without cards loses every boss at its meant level and at 15 except Greyjaw and the Bone Warden at
15; with a level's cards and the soul taken, a level-15 weave build beats all eight (88–480 s), a
sword build Varek, the Mother and the Warden (the Lake's Hum and the Thundercrown, as before,
are out of a sword's reach).

### 42.2 The level-up cards (`src/cards/*`, `src/ui/cards_view.js`, `src/styles/power.css`)

- **The pick** (`game.cards`, `Cards`): every `level_up` of the player queues one pick
  (`levelsOwed`); the panel opens by itself 1.3 s later (real time, when nothing stands in the way:
  not down, not in a cutscene, no panel, not typing) and pauses the game. Three different level
  cards drawn by rarity (common 60, rare 30, epic 10), never a card at its top rank. Keys 1/2/3 or a
  click take one; R (or the Reroll button) draws three new ones, once per offer of a level; Esc,
  the close button or "Later" leave it waiting behind the **Level up chip** (top middle, under the
  mission line), which opens it again; several waiting picks follow one another. A soul pick (§42.3)
  comes first and has no reroll. A card picked again rises a rank (II, III; `max` 3). The offer on
  screen is saved as it was (no free reroll by reloading) and the draw's generator state is saved.
- **Old saves**: a save with no `plugins.cards` (version 1) owes one pick for each level past the
  first (`game.deserialize`): the chip shows and the pick opens on its own once.
- **The pool** (`data.js`): 30 level cards — sword (Riposte, Whirlwind Ender, Splitting Ender,
  Crescent Cut, Lunging Opener, Sundering Blows, Reaper's Spark, Spellblade, Shattering Ender), the
  Weave (Echoing Weave, Second Charge, Forked Weave, Essence Fusion, Overflow, Woven Guard, Seeking
  Weave, Lingering Weave, Enchanted Edge), movement (Cutting Roll, Warding Roll, Blink, Twin Roll,
  Frost Steps, Momentum) and survival (Second Wind, Bursting Shield, Thorned Hide, Kindled Draught,
  Guardian Wisp, Ember Heart) — and 24 soul cards, three a boss. Every card says what it DOES, with
  its numbers by rank (`P`), and shows it in the world (a ring, a crack, a trail, a mark over a foe,
  a shield round you, a wisp, a spark flying home) with its own sound (`card_*` in `sfx.js`). No
  card is a flat small percentage (a test holds it).
- **The runtime** (`game.cardFx`, `CardFx`, a layer entity drawn over the actors): hooks in
  `player._swordSwing` (`swingBoost`, `onSwing`), `tryDodge`/`_rollStep`/`_endRoll`
  (`onRoll`, `rollMul`, `onRollStep`, `onRollEnd`), `combat.damage` (`absorb` after a weave's ward:
  shields, the ward ring, Second Wind, the soul cards' halving; `outgoing`: armour ignored; a
  sundered foe has no armour; `blow_evaded` when a blow meets the player's roll), the bus
  (`spell_cast` now carries its `cast`, `spell_hit`, `damage`, `death`, `item_used`) and wrappers on
  the Weave's `spawn` and `end` (seeking, lingering, the stag's wind). Re-emitted weaves (echo, the
  second charge, the forks) go through the Weave's own `pending` (free, as the echo twist).
  **Targets**: a card or a power strikes only a foe (`cardFx.foe`: a boss in its fight, or a
  creature `isFoe` that is hostile or provoked), never a person (Lyra, a villager, a guard, a
  companion: `combat.canHarm` says yes to them since round 14b, so it is not what is asked), never
  a pet, never a waiting boss.
- **The Character panel** gets a **Cards** box (every card, its rank, what it does; a "Choose a
  card" button while one waits) and, once a soul is taken, **Souls taken** (each power, "Put on Z").
- Works with every build: the sword cards ride the swing, the Weave cards the cast, the rest the
  roll and the blows on you; the bot plays both (`stats_sim` `DECKS`).

### 42.3 Boss souls (`src/bosses/soul_take.js`, `soul_powers.js`, `src/ui/soul_take_view.js`)

- **When**: a boss in its fight under `SOUL_AT` (15%) of its health, within `SOUL_REACH` (54 px of
  its edge) and a clear line: its flame flickers over it and the prompt says "Hold X: take the soul
  of …" with the odds in words. X and Z are keys nothing else used. Only bosses; never a creature,
  a person or the tempter.
- **The contest**: X held pulls (`contest(ratio)`, the boss's `bossSoulStrength` (20 + 3 × its
  level) against the Unkindling's `powerOf`, coldfire's faster pull included): 2–5.5 s, and from a
  ratio of 0.75 a struggle every 1.2 s (a flare in its colour 0.3 s before: the tell) that wins back
  `jerk` of the pull and shoves you. The boss is held (`soulHeld`: no move, no blow lands on it from
  anyone). Letting go, a roll, a blow on you, a panel, stepping out of reach or falling ends it; a
  soul pulled back to nothing (`freed`) tears loose: the boss mends 4% and fights on, and cannot be
  pulled again for 3 s. At about 2.3 a soul cannot be pulled ("too strong for you yet").
- **Taken** (`takeIt`): `beginDefeat`; it sags and does not get up (`soulTaken`: no yield, no walk
  off); `boss_defeated { soul: true }`, its rewards as a defeat. You get its **power** (`POWERS`,
  on Z or a click on the slot left of the hotbar: Fire-Axe Slam, Pack Howl, Brood Leap, Tidal Wave,
  Gravelight Shield, Rime Charge, Bell Stroke, Iron Sweep; free, a cooldown, a wind-up or a mark you
  see, the better of sword and Weave power), a **soul card pick** (`cards.queueSoul`), a
  **permanent boost** (`SOUL_BOOSTS` through the stat source `souls`), and **coldfire**
  (`coldfire.take('boss', …)`: the bar, the mark, the cold signs, the faithful, §37.9–§37.11);
  whoever sees it sees dark magic (`onSeenDarkMagic`). Saved: `{ taken, powers, active }`.
- **Varek is a person** (LORE §2 "At the edge of death"): `murder.isPerson` accepts him once his
  soul is taken, so his death goes through `murder.kill` (cause `'unkindled'`, silent, unmarked):
  a record, witnesses, the case, the tempter's count, `villager_killed`. Sabeth grieves (her memory,
  `flags.sabeth_grieves`); `flags.varek_killed`. Beaten the ordinary way he yields as always.
- **Finishing or sparing** stays: a boss brought to nothing by blows is beaten as before, and gives
  no soul, no boost and no soul card.

### 42.4 Checks

`tests/r17_foe_power.test.mjs` (8), `tests/r17_cards.test.mjs` (41: the pick, reroll, ranks,
saves, migration, every level card, every soul card, every build, never Lyra or a villager),
`tests/r17_souls.test.mjs` (10). Browser: `scripts/r17_power_check.mjs` (1920x1080 and 1280x720,
keys and the mouse: the pick, the chip, the Cards box, cards in a fight, a soul taken, the power on
Z, Varek, frame cost). Sims: `scripts/stats_sim.mjs --only cards-bosses`, `--foe-power 1`,
`scripts/r17_early_sim.mjs`.

## 43. The god game (round 18, step 1; the author: "I want to be a god that has power. I am able to give it to people. Same world, same bosses.")

The player is no longer the stranger. A new game is a god's: an old, forgotten power waking
under a ruined shrine in Whisperwood (docs/LORE.md §14) that looks down on the land and acts
only through the people it empowers. The author asked for the god game in small steps, each
finished and playable; this section is the contract later steps build on. Code: `src/god/*`,
`game.god`, `game.godView`; styles `src/styles/god.css`.

### 43.1 The start and the presence

- `game.newGame({ god: true })` (the title's New game) builds the same world, then
  `game.startGod()`: `god.begin()`, the gift marks, the god's view, `game_start { god: true }`,
  and the opening (four lines at the shrine; click, Space or Enter goes on, Skip ends it).
  No prologue, no stranger, no mountain, no hearthwatch, no welcome in the chat.
  `game.newGame()` with no options still starts the stranger's game (the automated checks and
  old tests use it), and an old save continues the stranger's story (§43.6).
- **The presence.** `game.player` stays an object (hundreds of systems read it) but in a god
  game it is no body (`src/god/presence.js`): `presence: true`, hidden (never drawn), not
  solid, faction `'presence'` (no side: nothing is hostile to it), never harmed
  (`combat.canHarm` refuses it both ways), never a companion (`party.canTake` is false for
  everyone in a god game), never empowered, and its `update` does nothing. It sits at the
  shrine. Any new system that reads `game.player` as a body must ask `game.god?.active` (or
  `player.presence`) and stand down; any that reads it as *where the world is watched from*
  asks `focusOf(game)` instead.
- **The god's eye drives what the player's position used to** (`src/god/focus.js`):
  `focusOf(game)` is the middle of the god's view in a god game, the player otherwise;
  `focusHalf(game, margin)` half the view. Creature dormancy (`creature_ai.dormant`), the
  villagers' off-screen shortcuts (`npc.farFromPlayer`; `visibleToPlayer` already reads the
  camera), the spawner's near zones and spawn distance, and the objects' near updates read it.
- **Stood down in a god game:** the story director's scene triggers and meetings, the
  bosses' approach warnings and arena starts (the great ones wait in their places until
  step 4), the missions system's update (the stranger's errands, lessons and hints), Lyra's
  barks (words to the stranger), the companionship toast, the travel toasts, the stranger's
  HUD, chat, touch layer and coach (`.god-mode` in god.css), the UI's people/pack/talk/ask
  hotkeys, and the game input (`input.enabled` stays false; `Input` ignores canvas presses).
  Esc still opens the menu (Settings, save, quit) when no god card is open.
- **Lyra** is set `apart` (reason `own_life`, silently) and lives her own day; she has never
  met the god and nobody walks with it.

### 43.2 The view and time

- `GodCamera` (`src/god/god_camera.js`, `god.cam`): pan with W A S D or the arrows (900 CSS px
  a second), the screen edge (14 px band), or a drag with any button (5 px before it is a
  drag, not a click); zoom with the wheel toward the mouse (or + and -). The zoom is the
  renderer's whole-pixel scale, `SCALE_MIN` 1 to `SCALE_MAX` 6 (`viewMetrics`' `forceScale`):
  at 1 a 1920x1080 screen sees 120 x 67 tiles, the whole village. The view stays in the
  world (`camera.clampToMap`). Follow a person (card's Follow or F; any pan lets go); Home goes
  back to the shrine (H stays the game's Notices, V Hearthvale today). It runs on real time, so a paused world still pans. Saved: scale and
  the point looked at.
- The ground cache holds 72 chunks (`map.js MAX_CHUNKS`): the farthest view needs 54, and
  a cache smaller than the view rebuilt the ground every frame (250 ms a frame before).
- **Time:** `god.speed` 1, 2 or 4 and `god.paused` (Space; 1, 2, 3). `game.update` runs
  `game.worldStep(dt)` `god.stepsPerFrame()` times a frame (0 paused); the camera, bubbles,
  saving and the UI run once a frame on real time. `game.paused` (a menu open) still stops
  everything. A new speed is a new entry in `SPEEDS` and its key in the view.
- **Picking:** a click (not a drag) picks the nearest actor within ~13 px of the point (people
  before creatures), else the shrine, else the place (`locations.at`). Hover rings the actor
  under the mouse; the open card's person has a gold ring.
- **The HUD** (`src/god/view.js`): your power (left to give, in people, of the pool), the
  clock with the pace buttons, your people (each empowered person, click to look and follow),
  the shrine button, a line of keys at the bottom, toasts under the top bar. Every card has
  its ✕ and closes with Esc; nothing uses `alert` or `confirm`.

### 43.3 The temple, gifts and reactions

- **The shrine** (`src/god/shrine.js`): an entity (`id 'god_shrine'`, `type 'shrine'`,
  drawn and lit, `hit(x, y)` for clicks), never a tile change. It stands at the nearest free
  3 x 2 patch to `SHRINE_ANCHOR` (tile 94, -9: the deep Whisperwood just north of the vale,
  y < 0 always), and the wild trees and brush within 4 tiles are cleared once (out in the
  wilds only; nothing with a story or an inventory). Its card says what it is. Step 2 brings
  people to it (prayer, talk).
- **Powers** (`src/god/powers.js`, pure): `POWERS` — weave gifts cast through the Weave
  (`lightning` bolt+storm, `fire` bolt+fire, `ward` ward+raw, `bind` bind+nature; each
  compiles as a trusted weave) and body gifts (`strength`, `speed`, `darksight`, `healing`).
  `fights` marks a gift that makes its holder stand against a foe (lightning, fire, bind,
  strength). Shares are `SHARES` 5, 10, 25, 50, 100 percent; `scaleOf(share)` gives
  `{ dmg, size, gap }` (5%: half a weave's harm every 5.8 s; 10%: 0.66x every 5.5 s; 100%:
  3x every 1.4 s); `bodyEffect` the body gifts' numbers. A new power: its `POWERS` entry
  (name, kind, color, blurb, `fights`, its weave), its use in `use.js`, its words in
  `reactions.js` `LINES` if it shouts, a test.
- **The pool** (`god.pool`, `POOL_START` 30): the most power out in people at once
  (`given()`, `left()`). Step 3 grows it (levels, offerings).
- **Rules** (`god.give(e, power, share)`, `god.take(e, toShare = 0)` → `{ ok, reason }`):
  only a person (`isPerson`: Lyra or a villager with a profile; never a creature, a boss or
  the presence), alive, never a child (`isMinor`: under 16; reason `'child'`); one gift a (fix round 1: several gifts, §51.7)
  person (a different power replaces it; the same power raised or lowered counts only the
  difference against the pool; reason `'pool'` when it does not fit); taking back lowers to a
  smaller share or to nothing, never raises. A dead person's gift goes back to the pool. Bus:
  `god_gift { id, power, share, kind }` (give, change, grow, shrink), `god_take`, `god_time`,
  `god_zoom`, `god_raid`, `god_gift_used`, `god_reaction`, `god_told`, `god_begin`,
  `god_opening`, `god_opening_done`. Every give and take writes a line in `god.log` and a
  toast.
- **The mark** (`src/god/marks.js`): a ring of the power's color under the person, a small
  rune over their head, a glow at night; brighter and wider with the share. Everyone sees it.
- **Reactions** (`src/god/reactions.js`): by the game's rules, the faithful (Aveline, Wenna,
  Bram, Hobb: `AWE`) in awe, the superstitious (Corran, Petra: `FEAR`) afraid, everyone else
  startled, Lyra wary (it is no Weave of hers); losing it all is a loss (relief for the
  fearful and for Lyra). A start (an icon), a line aloud, and a new gift is told to the
  nearest awake grown person (never a child) within ~9 tiles. With Claude reachable, **one** call
  (`brain.providers.current().complete`, schema `{ thought, say }`, tier quick) writes what
  they think and say; without it, if the call fails, or with no answer after `REACT_LIMIT_MS`
  (20 s), their offline lines. The card shows
  the thought (marked "(Claude)" when Claude wrote it). `god.thoughts` keeps the last one.

### 43.4 Powers in use

- `GiftUse` (`src/god/use.js`, `god.use`), each world step, for each empowered person:
  a weave gift that fights is cast at the foe they fight (or the nearest foe they can see
  within `CAST_RANGE` 120 px), with `caster.magicPower = scale.dmg` and a charge of
  `0.6 x share`, every `scale.gap` seconds, never asleep; a ward is cast on themselves when a
  foe is within 80 px; healing closes their wounds and mends the hurt within its radius;
  sight in the dark calls out a foe at night from 150 px x its reach. Speed is in the legs
  (`god._apply`: `speed` x `speedMul`, restored when taken; for an actor the stat pipeline
  manages, Lyra, through its source `god_gift`, since the pipeline rewrites `speed`).
- `npc.js` reads three helpers: `giftFightsThreat` (a fighting gift makes a villager who
  would run stand and `startFight` the threat, leash 240), `giftHoldsRange` (a weave gift
  stands and casts from range instead of walking in), `giftMeleeMul` (strength: harder blows,
  more knock-back). People with no gift fight or flee as before. A foe is anything hostile,
  never the presence, never a waiting boss.
- **Night raids** (`src/god/raids.js`, `god.raids`): at 21:00 and 1:30 each night a small
  pack (wolves most nights, slimes or skeletons now and then) comes out of the dark ~110 px
  from someone awake out of doors (`isIndoors`: under a roof, by tile), an empowered person
  first, else the watch, else anyone. With nobody out of doors (the small hours) the pack
  `prowl`s the village lanes instead, so a night's raid is never lost. Raiders
  (`creature.raider`) may walk into the village (`creature_ai` reads it beside `villager`);
  at daylight every raider lets go of its prey (`leaving`), heads back where it came from,
  and is gone once out of the god's sight. `raids.raid({ target, species, n })`
  starts one now (tests and checks).

### 43.5 Saves

`game.serialize()` writes `mode: 'god' | 'stranger'` and, in a god game, `god:
god.serialize()` (pool, gifts, speed, log, opening seen, the camera, the raids' nights).
`continueGame` loads a `mode: 'god'` save into a god game; `god.deserialize` drops a gift to a
child or one that would overdraw the pool, whatever a save says. The presence, the shrine and
the marks are rebuilt, not saved.

### 43.6 Old saves

A save from before round 18 has no `mode`: it continues **the stranger's story** exactly as
it was (the title's Continue says "the stranger's story"). Nothing in it is changed or lost;
only a new game is a god's.

### 43.7 What later steps build on (not built yet)

- **Step 2, faith and the temple:** people visit the shrine, pray, talk to the god there and
  in dreams; `god.thoughts`, the reactions and `god_told` seed what they believe; followers
  decide for themselves whether to follow. Faith will feed `god.pool`.
- **Step 3, power:** levels of power, statues, signs, offerings and sacrifices, miracles of
  the god's own; `POOL_START` grows; a new share above 100% is not planned.
- **Step 4, the bosses:** followers hunt the great ones; the bosses' manager stops waiting in
  a god game; boss talk; raids grow.
- **Step 5:** hidden warnings, betrayal (a follower who turns: `god.take` all at once is
  already the god's answer), the temple destroyed.
- **Step 6, possession:** the god's hunger (LORE §14, hidden) — taking a living body. The
  presence is where a body will be attached; every system that stands down for the presence
  today is the list to revisit.
- **Steps 7–10, the living village:** houses, families, jobs, births, building, the people's
  real conversations.

## 44. The god game, step 2: faith and the temple (round 18; the author: "go and make the second part")

Step 2 builds what §43.7 promised for it: people's faith and their own decisions to follow,
the shrine as a place people walk to and pray at, words at the shrine, and dreams. Code:
`src/god/faith.js` (`god.faith`), `src/god/talk.js`, `src/god/dreams.js` (`god.dreams`);
`god.talks`, `god.prayers`; the card and HUD in `src/god/view.js`. Never a child (no faith, no
pilgrimage, no dream, no words), whatever happens or a save says.

### 44.1 Faith and stances

- Each grown person holds `faith` 0..100 and a `stance`: unaware (0), curious (above 0),
  believer (`BELIEVE_AT` 35), follower (chosen), refused (chosen; they think again after
  `REFUSE_DAYS` 3), lapsed (a follower under `LAPSE_UNDER` 20). `faith.of(id)`,
  `faith.add(e, n, why)`; bus `god_faith { id, stance, was, faith, why }` on every change of
  stance.
- What moves it (`FAITH_GAIN`): a gift given (+15 + share/4), changed or raised (+6), lowered
  (-8), all taken (-22); told of a gift by the one who holds it (+8, `god_told`); seeing a gift
  at work within 140 px (+4, once a day each, `god_gift_used`); a visit to the shrine (+2/+4);
  words at the shrine and dreams (below). The faithful (`AWE`) gain more, the fearful (`FEAR`)
  and Lyra less.
- **Decisions are theirs** (`faith.decide`, every morning from 6:00, once a day each): at
  `DECIDE_AT` 40 (Lyra `LYRA_DECIDE_AT` 70) they choose, with a chance that grows with faith,
  +0.25 for the faithful, -0.25 for the fearful, -0.15 for Lyra. The god is told (a notice and
  the log): "Bram has decided to follow you." / "... not to follow you."
- **The pool** grows by `POOL_PER_FOLLOWER` 5 for each follower, to `POOL_MAX` 100
  (`god.basePool` + `faith.poolBonus()`, `god.recountPool()`, bus `god_pool`). A pool that
  falls under what is given (a follower lapses) keeps the gifts; nothing more can be given
  until it is back.

### 44.2 The temple and pilgrims

- The shrine is a place too (`old_shrine`, kind ruins, in `locations`), at the nearest free
  spot to `SHRINE_ANCHOR` (78, -10: forest floor east of the old Crown path) that a path from
  the town square reaches (`shrineSpot` asks the pathfinder). The way there goes through
  Whisperwood: its wolves and boars are a real danger to pilgrims (a gift can keep them).
- `npc.currentEntry` asks `faith.entryFor` (after errands and before funerals): followers go
  to pray between `PRAY_HOURS` 15–17; a curious person or believer with faith 20+ goes once to
  look between `LOOK_HOURS` 13–15; someone a dream sent goes 8–11 that morning; once there they
  stay `STAY_HOURS` 1 game hour. Never instead of sleep.
- At the shrine (`atShrine`: within `SHRINE_REACH` 64 px), once a day each, they pray aloud
  (`prayerFor`: their own prayers for some, common ones for all); the god hears every prayer
  (`god.prayers`, bus `god_prayer`, the HUD's Prayers list: click one to look at them).

### 44.3 Words at the shrine

- While someone stands at the shrine their card has "Speak to them, from the stones": the
  god's words (`speak(game, e, text)`, at most `MAX_WORDS` 280). With Claude reachable, one call
  (schema `{ say, thought, faith_change -15..15, decision none|follow|leave }`, quick tier,
  `REACT_LIMIT_MS`); without it their own answer by the words' tone (`tone`: kind, harsh, a
  question, a promise) and who they are (`offlineAnswer`). Faith moves by the answer; a
  "follow" (faith 30+) makes them a follower, a "leave" a refusal. Both sides go in
  `god.talks` (the card shows the last four); bus `god_spoke`, `god_answer`.

### 44.4 Dreams

- At night, to someone asleep (`dreams.canDream(e)`: grown, a person, night, asleep, not
  dreaming already, dreams left), anywhere: the god's words for a dream (`dreams.send`, at most
  `MAX_DREAM` 240). `DREAMS_A_NIGHT` 3 a night, one more for every two followers; one a night
  each. When they wake (daylight and up), it is read once (`dreams.update`): Claude (schema
  `{ wake, thought, faith_change, seek }`) or their own lines; faith moves; `seek` sends them
  to the shrine that morning. Bus `god_dream`, `god_dream_read`. The card says "They are
  dreaming your dream" until then.

### 44.5 After the step 2 tester (round 18)

- Pilgrims always walk: the villagers' "skip the trip when nobody watches" never applies to a
  road to the shrine (`vl:god-*` entries), nor to any trip that ends in the god's sight.
- The dead are no one's followers (`faith.followers()`/`believers()` count the living); the
  pool shrinks within a second of a death. Their card says they are gone.
- Words at the shrine raise a person's faith by at most `WORDS_GAIN_A_DAY` 12 a day (harsh
  words have no cap); a gift's faith comes once a day each (giving and taking back again and
  again earns nothing). An answer is not given to someone who left the stones or was struck
  down before it came; the downed and the asleep cannot be spoken to. One answer at a time
  from each person; others can be spoken to meanwhile.
- Only someone who has felt the god (faith above 0, not refused or lapsed) prays at the stones;
  a passer-by does not. "Thank you for what you gave" is a prayer of the gifted only.
- Followers stay at the stones through the prayer hours (15–17); a look or a dream's visit
  lasts `STAY_HOURS` 1. A refusal thought over again is not news (no second notice).
- A cold dream still leaves its dreamer having felt something (faith at least 1).
- **Lyra** believes, decides and, once she follows, counts toward the pool like anyone. Her day
  is her own mind's (`own_life.js`), so she goes in her own hour: `faith.lyraEntry` gives her
  own plan an entry at the stones, `LYRA_HOURS` 17–18 once she follows, 9–11 the morning a
  dream sends her. She stands there her own way ("I'm not praying. I'm listening.").
- At night the HUD lists who is asleep and can be sent a dream ("Asleep now"): they are under
  roofs, out of sight. Names are said without titles (`names.js` `shortName`: Aveline, not
  Sister). The HUD says "Over by N%" when the pool fell under what is given.
- Esc in the Speak or dream box closes the card at once (round 18 step 3's tester; it first
  left only the box).

### 44.7 The stones' quiet (the author: "fix them")

`src/god/shelter.js`: in a god game, someone on the road to the old shrine (a villager whose
entry is the shrine's, `vl:god-*`; Lyra on her own way, `entry.god`) or within `QUIET_RADIUS`
160 px of it is left alone by beasts: `creature_ai.scanTarget` never picks them and
`targetValid` lets them go. LORE §14 already said the clearing is quiet; now its road is too.
Night raids are not beasts of the wood's road and keep their rules.

### 44.8 The god in the village's talk

`src/god/gossip.js`: what the god does is news in Hearthvale's own gossip (`village.addRumor`,
kinds `GOD_RUMORS`: a gift, a gift used on a beast, a power taken back, a new follower, the
stones speaking, a dream that sent someone up there). The one it happened to and those near
hear it first; it spreads one listener at a time like all news, and villagers bring it up with
each other and in what they say (their minds read the rumors they have heard). Hearing a piece
of god-news moves the hearer's faith by `HEARD_FAITH` 3, once for each piece (`credit`, each
second; saved as `god.heard`).

### 44.9 A god's Settings (the author: "fix the stuff in settings that doesn't make sense now")

`layoutFor(game)` picks `GOD_LAYOUT` in a god game and from the title (a new game is a god's),
`SETTINGS_LAYOUT` only while a stranger's game is in play. A god's Settings: the god's name;
saving; the years; volume; minds; screen (interface size, reduce motion, frame rate); words.
Gone for a god: dying, finishers, stat points and Try all magic, the weave aim guide, the
phone's touch controls, the mission line, the camera zoom (the wheel sets it), the cutscene
voices. Controls says the god's keys and links How to play. The menu's hint reads "Your name,
sound, minds".

### 44.6 Saves and what is next

`god.serialize()` adds `basePool`, `faith`, `dreams` (waiting dreams, the night's count, what
was read), `talks` and `prayers`. A step 1 save loads with no faith and its base pool. Step 3
(levels of power, statues, signs, offerings, miracles) builds on `faith` (offerings by
followers), `god.pool` (levels) and `god.prayers` (answering a prayer with a miracle).

## 45. The god game, step 3: power (round 18; the author: "I shouldn't be able to access my own full power and give a lot of stuff to people until I rise … at first maybe I would just control statues"; "they still try to talk to me and give me sacrifices … so I can give them miracles. I can make my own thing, but a rare, unknown thing"; "I will give them signs, so they would see I'm a real god")

Step 3 builds what §43.7 and §44.6 promised for it. Code: `src/god/levels.js` (`god.levels`),
`src/god/statues.js`, `src/god/signs.js` (`god.signs`, `SignFx`, `DeadWell`),
`src/god/offerings.js` (`god.offerings`), `src/god/miracles.js` (`god.miracles`),
`src/god/minds.js` (`god.minds`); the HUD and cards in `src/god/view3.js` (mixed into
`GodView`); styles at the end of `src/styles/god.css`. Never a child, whatever happens or a
save says.

### 45.1 Levels of power

- `LEVELS` (five): `{ n, name, at (renown), reach (tiles from the shrine), maxShare, people,
  dreams, pool, mightCap, brings }`. 1 *A whisper* (0; 14 tiles: the clearing; 10%; 3 people;
  3 dreams; pool 30; might 20), 2 *A murmur* (40; 50 tiles: the north of the vale; 25%; 4; 4;
  40; 40), 3 *A voice* (120; 110 tiles: nearly all the vale; 50%; 6; 5; 55; 70), 4 *A
  presence* (250; everywhere; 100%; 8; 6; 75; 110), 5 *A power* (420; everywhere; 100%; 10; 7;
  100; 160; miracles).
- **Renown** only grows (`levels.gain(n, why, { might })`): every point of faith gained anywhere
  (x0.25, from `faith.add`), a prayer heard (+2), a gift used against a foe (+3, once a day each:
  `onDeed`), an offering accepted (its meaning x1.5), an ask answered (+8). `god_level
  { level, was }` on a rise, a notice and a log line saying what it opens.
- **Might** is spent on signs and miracles: start 10, capped by the level; fed by faith gained
  (x0.1), prayers (+2), offerings (their meaning), each morning (2, and 2 for each follower),
  half a point an hour. `levels.spend(n)`, `canSpend(n)`.
- The level folds in the pool: `god.basePool = levels.info.pool`, followers still add 5 each
  (`POOL_MAX` 200; fix round 1: no cap, and levels past five, §51.8). `god.give` refuses a share above `maxShare` (reason `'level'`, `need`) and a
  new person past `people` (reason `'people'`); a gift given before (an older save) is kept and
  can be lowered, never raised past the level. Dreams a night are the level's (+1 for every two
  followers). Tests and checks: `levels.setLevel(n)`.
- The HUD shows the level, a bar to the next with what it brings (the whole table in its
  tooltip) and a might bar.

### 45.2 Statues and signs

- **Statues** (`Statue`, entities, never solid, never a tile change): two at the shrine
  (`shrine_w`, `shrine_e`, in the wood), one on the green by the well (`green`, near tile 74,63),
  one by the chapel door (`chapel`, near 94,55). Each faces one of 8 directions (`face`) and
  can be moved up to `MOVE_MAX` 2 tiles from home (`off`). Saved by key. **The dead well**
  (`DeadWell`, `god_well`): a dry well-ring beside the stones (the square's well is alive and
  canon keeps it so).
- **Signs** (`SIGNS`): `{ level, cost (might), target: none|statue|person|point|well, sees (px),
  faith, fear, lasts, rumor, night?, ominous? }`:

  | Sign | Level | Cost | What it does |
  |---|---|---|---|
  | `statue_turn` | 1 | 2 | the statue turns to face the nearest awake grown person (or around) |
  | `statue_move` | 1 | 3 | one stride toward them (or back home) |
  | `candles` | 1 | 1 | candles at the stones lit (or snuffed); they light the ring at night |
  | `wind` | 1 | 1 | a wind through the clearing |
  | `crows` | 2 | 4 | crows circle over someone (or their roof); ominous |
  | `shrine_light` | 2 | 5 | a pillar of light over the stones, night only, seen from the vale |
  | `mend` | 2 | 5 | heals someone fully (a child too: healing is no burden); answers `heal` asks |
  | `bless_fields` | 2 | 5 | sparkle where it falls; answers `harvest` asks |
  | `door_mark` | 3 | 6 | a mark burned on their home's door (3 days); ominous |
  | `bolt` | 4 | 10 | strikes whatever is under the point (fix round 1, §51.12): a person, a raider, a great one, a house, a tree or the ground; ominous |
  | `well` | 4 | 15 | the dead well runs again (once, for good) |

- `signs.check(id, target)` → `{ ok, reason }` (`level`, `night`, `done`, `target`, `child`:
  never an ominous sign laid on a child, `reach`: the point within `reachPx(level)` of the
  shrine, `might`); `signs.make(id, target)` does it, spends, notes it, emits `god_sign`, and
  leaves a **mark** (`signs.marks`: point, until, who has seen it).
- **Seeing**: each second, everyone awake, grown, out of doors (or, for a healing touch, in the
  same house) within `sees` of a mark sees it **once**; the one a sign is laid on sees it at
  once. `effectOn(e, sign)`: faith and fear (`AWE` x1.3 faith, half fear; `FEAR` x0.6 faith,
  x1.6 fear; Lyra half of both). `faith.addFear` (0..100, fades 15% each morning, holds back
  deciding to follow: -fear/250); cards show fear and the mood "Uneasy" at 30+. Each seer
  thinks about it (`minds.think`: the first two ask Claude, the rest their own lines, quietly
  after the third), bus `god_sign_seen`.
- **The talk**: the first to see a sign carries the news (`GOD_RUMORS` `god_sign_*`); hearing
  it moves faith by `HEARD_FAITH` and, for the ominous ones (`fear` in the rumor), fear.
- **The view**: X (or the Signs button) opens the signs panel (locked ones say the level they
  need); a sign with a target asks for a click (a ring shows the reach; Esc cancels). A
  statue's card turns or moves it; the shrine's card lights the candles, sends a wind, raises
  the light; the dead well's card makes it run; a person's card has "A sign for them" (a
  healing touch, crows, a mark on the door).

### 45.3 Offerings and asks

- `OFFERINGS`: bread (worth 2), coin (3), candle (2, lights the candles), a lock of hair (4),
  a hen (7, costs a poor house 2 days), something precious (11, a ring, a knife, a letter…;
  costs 3 days). There is no other kind: never a child, never a person (`bring` refuses any
  other kind; a save is cleaned of them).
- After a prayer (`god.update`), `offerings.maybeBring(e)`: followers 55%, believers 35%, the
  curious 15%, +30% for the desperate, +10% the faithful, -10% the fearful. The desperate bring
  more (a hen from the poor, something precious from the rest). Lyra brings nothing: she
  listens. An **ask** (`askFor`): heal (themselves when hurt, their family when hurt, or their
  own worry: Elda for Pip, Mira for Petra), harvest (farmers, beekeepers), safety (the watch,
  hunters). Asking for a child's healing is a prayer, never a sacrifice.
- The god sees each offering (HUD "Offerings on the stones", the giver's card) and **accepts**
  (`accept(n)`: might and renown by its meaning, worth + 2 per day it costs; faith +3, +2 more
  if it hurt; a cost on the giver's house: the card says it and the mood is "Going without")
  or **refuses** (`refuse(n)`: they take it home; faith -6 - worth/2; a thought of loss).
  Unanswered for a day, the stones keep it quietly. Bus `god_offering`, `god_offering_taken`.
- An accepted ask stays open `ASK_DAYS` 2 (HUD "Asked of you", with how to answer). It is
  **answered** by: `heal` a healing touch on the one asked for or the Healing gift; `harvest`
  blessing the fields; `safety` a fighting gift or a ward on the asker or their family, or a
  foe struck by a gift near their home. Answered: faith +12 (x1.3 the faithful, x0.7 the
  fearful), renown +8, might +3, a thought, news (`god_answered`). Left: faith -7, a thought.
  Bus `god_ask`.

### 45.4 Miracles of the god's own

- `miracles.check()`: level `MIRACLE_LEVEL` 5, at most `MAX_MIRACLES` 6, one every
  `MIRACLE_DAYS` 3, `MIRACLE_COST` 60 might. `compose({ name, shape, essences, twists, color,
  glyph })`: a name of 2–24 letters (not one already made), a shape of `MIRACLE_SHAPES`, one or
  two essences, up to two `MIRACLE_TWISTS`, a colour and a glyph from their lists; the weave
  must validate (`validateWeave`). It becomes a power (`registerPower`; `powerOf(id)` is how
  every god module looks a power up now), kind weave, fights unless a ward, with its colour and
  glyph, and is given in the chooser like any power (marked "Your own").
- When its holder uses it, everyone awake within 220 px sees it once: faith +8, fear +6 (by
  nature), a thought (Claude for the first two), news once a day (`god_miracle`). Bus
  `god_miracle`, `god_miracle_seen`.
- M (or the Miracle button) opens the composer; below level 5 it says when it opens.

### 45.5 The mind

`Minds` (`god.minds.think(e, { kind, about, feeling, offline, prompt, quiet })`): the thought is
set at once from their own lines (the game never waits for Claude). With Claude reachable and a
prompt, one call (schema `{ thought, say }`, quick tier, `REACT_LIMIT_MS` 20 s) rewrites it in
their voice. No floods: calls wait in a queue of `QUEUE_MAX` 8 and at most `PER_MINUTE` 6 start
in any minute of real time; what does not fit keeps its own line. The step 1 and 2 calls (a
gift's reaction, words at the shrine, a dream) are the player's own acts, one at a time, and
keep their direct calls.

### 45.6 Saves

`god.serialize()` adds `levels` (renown, might, the day, deeds), `signs` (candles, the well,
marks, struck trees), `offerings` (offerings, asks, costs), `miracles` (definitions,
cooldown, who has seen them) and `statues` (face and offset by key). A step 1 or step 2 save
has none: its renown is folded from the faith it holds (x0.25), its might starts at 10, and
its gifts are kept even above the level's share.

### 45.7 What later steps build on

Step 4 (followers hunting the great ones) can use renown for the deeds (`onDeed`), signs for
omens before a hunt, offerings asking for a beast gone. Step 5 (warnings, betrayal, the temple
destroyed) can read fear, refusals and ignored asks. Step 6 (possession) wants the level: a
body is taken only at the top.

### 45.8 After the step 3 tester

- The same kind of sign seen again the same day means less: full the first time, half the
  second, nothing after, for each person (`faith.of(id).signsSeen`). Candles lit and snuffed over
  and over farm nothing.
- An offering the stones keep quietly (unanswered for a day) opens no ask. An ask lasts the day
  it is taken and the next (`until = day + ASK_DAYS - 1`).
- Blessed fields answer only an asker whose home or work they fall within `HARVEST_REACH`
  480 px of. The heal hint names the level whose reach gets to the one asked for.
- The signs' layer is placed where the god looks every frame (`view.update`), so the reach ring,
  crows and candles show while paused. Crows are bigger with a pale edge; the ring is thicker,
  outlined and tinted inside.
- Offerings and asks sit at the top of the left panel. An offering with no ask shows no "null".
  The log says "Elda's offering (a hen)".
- A miracle's name is letters (any alphabet) with spaces, ' and -, two letters at least; names
  that differ only by spaces or case are the same name. `offerings.bring` refuses Lyra.

## 46. The god game, step 4: the great ones (round 18; the author: "I can't get into their bodies yet, because they wouldn't be able to handle my power, so I will need them to kill the bosses in the game, so they will be able to handle my power"; "some of them would do as I say and continue killing bosses and getting stronger"; "there will be fights in the village sometimes, like raids … so they would see I'm a real god"; "better communication with the bosses")

Step 4 builds what §43.7 and §45.7 promised for it. Code: `src/god/hunts.js` (`god.hunts`),
`src/god/boss_talk.js` (`god.bossTalk`), the great raids in `src/god/raids.js`, the view in
`src/god/view4.js` (mixed into `GodView`); `bosses.beginHunt` and the hunt branch of
`updateFight` and the damage hook in `src/bosses/manager.js`; `npc.js` reads
`hunts.entryFor`, `hunts.holds` and performs the `hunt` activity; `use.js` asks
`hunts.outsideArena`. Never a child, whatever happens or a save says.

### 46.1 Setting out

- **Urged:** the person's card has "Send against…" (each great one the god knows of: within
  its level's reach plus 40 tiles of the shrine, all at level 4, or one a hunt has reached),
  or words at the shrine (`talk.speak`) or a dream (`dreams` on waking) that name a great one
  (`BOSS_WORDS`) and an act (kill, face, hunt, go…) urge them (`hunts.heard`).
- `canSend(e, id)`: a grown person the god's faith reaches, alive, holding a gift, a follower
  or a believer, awake, up, not already hunting, the great one alive, known, not under a
  bargain, not hunted by another, and not refused or lost by them within `RETRY_DAYS` 1.
- **They choose** (`will`): faith/100 + share x 0.8 + 0.12 a great one already killed;
  +0.15 the faithful (`AWE`), -0.25 the fearful (`FEAR`), +0.15 the watch or a hunter,
  ±0.1 by their traits, -0.15 a believer not a follower, - fear/150, -0.3 hurt, - the great
  one's dread (0.05 a level past 4, less with kills), +0.1 urged by words, +0.05 a dream; Lyra
  -0.15. Offline they go at `GO_AT` 0.75. With Claude reachable, one call (schema `{ choice:
  go|refuse, say, thought }`, quick tier, through the minds' per-minute budget) decides when
  the will is within `CLAUDE_BAND` 0.45–1.1; outside it the game decides. A refusal is a
  thought and a log line. Bus `god_hunt_decided`.
- **They prepare** (`PREP_SECONDS` 20 of world time at home): gear from home (`gearFor`: the
  watch's spear, Hess's bow, Bram's hammer, a cudgel and coat: atk and def while out), and a
  companion if one will come (`findCompanion`: a grown follower or strong believer, the gifted
  and the watch first; they choose by faith and nerve). Then they walk.

### 46.2 The road and the edge

- `entryFor` gives them, in their day, the road: an entry `{ activity: 'hunt', spot, face,
  vl: 'god-hunt-N' }` to a walkable point outside the arena toward the vale (`edgeSpot`).
  `vl:god-*` entries always walk (§44.5): never moved while the god looks.
- All up and at their spots: the **edge** (`EDGE_SECONDS` 25): they stand and watch its
  ground; the god may speak to it (46.4), let them go in now ("Go in now"), or call them back.
  Greyjaw keeps the dark: at his den by day they wait for dusk. A hunt that never reaches its
  arena in `GIVE_UP_DAYS` 1.5 goes home.

### 46.3 The fight

- `bosses.beginHunt(id, hunt)`: the boss to `fight` at full health (unveiled), no intro, no
  Lyra, no camera; `active.god`, `active.hunt`. `updateFight` then asks `hunts.fightTick`; the
  player's leaving, framing and Lyra's part stand down. Its own brain fights whoever stands in
  its arena (`kit.pickFoe`: the presence is never a foe; adds never chase the presence).
- **The champion** (fix round 1: removed, §51.6; a follower is as strong as their level and gifts) (`damageMul`, through the manager's damage hook; measured headless, see
  reports/r18_step4.md): a boss's (or its brood's) blow on a hunter x max(0.12, 0.55 - 0.35 x
  share - 0.04 x kills) x (0.2 + 0.15 x the boss's level) x max(0.5, 1 - 0.25 x (others
  standing)); a hunter's blow on it x (1 + 0.6 x others standing) x (1 + 0.3 x kills) x
  max(0.3, 1.3 - 0.07 x level). Health x (1 + 3 x share) during the fight (`body`); the gift
  mends 0.6 x share + 0.5 x kills a second. They must fight on its ground (`outsideArena`:
  a weave gift does not hold range from outside 85% of its radius).
- **Wounded** under `FLEE_AT` 40%: stand or run (`fleeWill`: faith, share, kills, AWE/FEAR,
  others standing, the boss under 30%, fear). With Claude, one call (`flee|stand`) counts within
  0.6–1.4; offline at once otherwise. Under 14% those who stood think again (only the bravest,
  will 1.5+, stay). Fled: they walk home hurt; news `god_hunt_fled`.
- **Fallen**: an ally standing covers them; alone in its arena for `DOWN_GRACE` 6 s, the great
  one ends them (`murder.die`, cause `boss:<id>`: a body, the funeral, grief); a lost fight ends
  all its fallen. Their family lose 18 faith and gain 15 fear and think of it (Claude through
  the minds); everyone else who believed loses 4. News `god_hunt_dead`. Bus `god_hunt_dead`.
- **The soul** (round 17; fix round 1: gone in the god game, §51.16): under `SOUL_AT` 15% its flame shows; the hunt's row and card ask
  "Take its soul (Rowan)" or "Let it be" for 8 s while the hunters hold their blows; silent,
  the nearest decides (faith 60+, never the fearful); a person's soul (Varek's) is never taken
  without the god's word. Taken: `boss.soulTaken`, `beginDefeat(hunter)`.
- **Varek is a person**: beaten without his soul he yields and walks off, as ever; his soul
  taken, `soulTake.killPerson` kills him through the murder system with the hunter as the
  killer (everything rounds 14b and 17 built for killing a person holds).
- `FIGHT_MAX` 300 s: they are spent and come home (a great one that shrugs off the gift, under 35% harm, is said so). Lost: the boss goes home whole (`lose`).
- **Won** (`boss_defeated` during the hunt): each who did not flee gets the kill; renown +30,
  might +10; faith +10 each; a thought (Claude through the minds); news `god_hunt_won`. The
  god's stranger XP stands down (`progression.giveXp` returns in a god game).

### 46.4 Vessels and souls

- `vesselOf(id)`: `{ kills, souls, list, vessel }`, vessel = kills x `KILL_SHARE` 12.5 (100 at
  all eight; step 6 reads it). On the card: "Vessel · N%", the great ones, the souls.
- Their own strength, always (`applyVessel`): +40% health and +2 might per great one; each
  soul's `SOUL_BOOSTS` (health, might, armour).
- A soul in their hands is used in their fights (`soulStrike`): the last soul's power by name
  and colour every 1.5 x its cooldown within 90 px of the great one, 2.2 x their might.

### 46.5 Talking to the great ones (fix round 1: removed; the raid's group chat instead, §51.22)

- `BOSS_MINDS`: each one's voice (Claude's brief) and offline lines (hello, harsh, kind, a
  question, a truce, the village): Varek a man with a grievance (the ward line, his eye,
  Brindlecombe); Greyjaw a beast in short animal thoughts; the Mother of Slimes not a person
  (sensations only); the Lake's Hum a hum; the Bone Warden guards the way below; the Hollow
  Stag is wind; the Thundercrown only tolls; the Iron Shepherd keeps its fold.
- `canTalk(id)`: through a follower at its edge or in its fight, or a gifted follower within
  `TALK_REACH` 160 px of its arena; one answer at a time. `speak(id, text)`: one message
  (`MAX_WORDS`), one answer: Claude (schema `{ say, mood, bargain, price }`) or offline by what
  the words ask (`askedFor`) and their tone. The answer is said over the great one.
- **Bargains** (`bargains`, `price` per great one): `truce` (the hunt goes home whole; not
  hunted and no raid from its land for `TRUCE_DAYS` 3), `passage` (a truce of one day),
  `spare_village` (no raid from its land for `SPARE_DAYS` 7). The game bounds an offer: only
  that one's kinds (the Mother, the Stag and the Thundercrown make none), never under its
  price, at most 60. The card shows "It offers…: Accept · N might / Let it go"; accepting
  without the might waits. Bus `god_boss_spoke`, `god_boss_answer`, `god_bargain`; news
  `god_truce`.

### 46.6 The great raids

- Each day (`rollDay`, from day 2), a great raid comes with chance `greatChance` = min(0.75,
  0.12 + 0.08 x level + the village's average fear / 250) at an hour between 9 and 23, from a
  land (`RAID_LANDS`) whose great one is alive and under no bargain: Varek's bandits from the
  hills (for the Kettle's stores; a horn), the dead from the ruins (a wound on a grown person at
  the farm; the watch's shout), slimes from the quarry pools (the turnip field; a dog), Greyjaw's
  pack (a hen; every dog). The nightly packs of step 1 still come.
- **The warning** (`warnGreat`): a toast and a line from the watch, `god_raid_warn`, the HUD's
  red raid box ("A raid is coming … Look"); `WARN_SECONDS` 22 later the raiders
  (`greatSize` = min(9, 2 + level + fear/25)) come out at the village's edge toward their land
  and make for the prize, fighting whoever stands.
- **Outcome**: all beaten, "The village stood" (renown +8); at the prize `TAKE_SECONDS` 12 with
  no one standing (the watch, the gifted, anyone fighting within 160 px), they take it (never a
  child wounded) and go; news `god_raid_took`. A raid lasts at most 240 s.
- **What is seen**: a raider killed by someone carrying the god's power: the one it was on gains
  12 faith and a thought (once a raid), others within 170 px 6; news `god_raid_saved`. Someone
  hurt by a follower's power gains 12 fear, loses 5 faith (once a day), says so; news
  `god_raid_hurt`. Bus `god_raid_warn`, `god_raid`, `god_raid_took`, `god_raid_over`,
  `god_raid_hurt`.

### 46.7 The view

The HUD's top-left panel: the raid box, then "Hunts" (who → what · where they are; the soul's
Take / Let it be), above offerings and asks. A person's card: their vessel, "Send against…"
(each known great one with its level; locked ones say why), or "The hunt: …". A great one's
card (click it, or a hunt's row): what it is, its health, any bargain, the hunt (its people,
its last lines, Follow, Go in now, Call them back, the soul), and "Speak to …" with its offer.

### 46.8 Saves

`god.serialize()` adds `hunts` (the hunts with their phase, vessels, refusals, bargains, what the
god has heard of) and `bossTalk` (the talks, the offers), and the raids' plan, days rolled and
history. A hunt saved mid-fight goes on from the edge (the great one whole again); one still
deciding is a refusal. A step 1, 2 or 3 save has none of it and loads with no hunts.

### 46.9 What later steps build on

Step 5 (hidden warnings, betrayal, the temple destroyed) can read deaths on hunts, fear from
raids and hurts, refusals and bargains. Step 6 (possession) reads `vesselOf(id).vessel`: a body
that has held eight great ones can hold the god.

### 46.10 After the step 4 tester

- Their own numbers are kept (`hunts.bases`: health, might, armour before any hunt or vessel,
  saved): a load sets them back and adds the vessel and the road's gear again, so nothing grows
  with saves and loads (a mid-fight body is never kept).
- Words urge only by a great one's own name, as whole words (`BOSS_WORDS`: no "mother", "lake",
  "storm"), with an act ("kill", "face", "go after"…), and never in a warning ("don't", "never",
  "stay away"…).
- The HUD lists every hunt in hand, a soul waiting on the god's word first (`huntRows`).
- Called back is no defeat: outcome `called`, no day's rest from sending, the fallen carried out;
  "wounded" only for the hurt. Spent likewise.
- Varek beaten without his soul "yielded and walked off" (log, thought, card: "Beaten"); his soul
  is "his". Silent, nobody takes a man's soul.
- Raids' words: "Greyjaw's pack melted away", never "The the…".
- Family on either side of the bond (`kinOf`).
- Long words wrap in the talk; a great one's card in sentence case; "the Mother of Slimes"
  mid-sentence; "speak to him" for Varek; the raid box in two lines.

## 47. The god game, step 5: warnings, betrayal, the temple destroyed (round 18; the author: "I want some hidden things in the map, in the life, that would tell them that I am danger to them … Maybe not the person I'm talking to, maybe someone else"; "Maybe he actually has another idea, that he wants to betray me … Maybe he thinks he can do this. Maybe he can't"; "Make them with different backstories, with different kinds of needs, wants, good and bad"; how the god loses: "a betrayer kills you" and "the village destroys the temple", but "I'll be a god with no shrine, that's cool")

Step 5 builds what §43.7, §45.7 and §46.9 promised for it. Code: `src/god/backstories.js`,
`src/god/warnings.js` (`god.warnings`), `src/god/betrayal.js` (`god.betrayal`),
`src/god/uprising.js` (`god.uprising`, the seat, the altar), the view in `src/god/view5.js`
(mixed into `GodView`); hooks in `god.js` (`entryFor5`, `fall`, `seatPoint`, the prayer loop),
`faith.js` (`entryFor` goes to the seat, never to burned stones; `lyraEntry`; a betrayer never
decides to follow again), `talk.js` (`atShrine` reads the seat; the lie; words to the crowd),
`dreams.js` (a refused dream; a dream that asks for an altar), `signs.js` (none with no shrine;
seen signs push the warnings), `gossip.js` (the step 5 news; news with its own faith),
`levels.js` (`SHRINELESS_LEVEL`), `shrine.js` (flames, the struck flare, the broken stones),
`npc.js` (`god.entryFor5`). Never a child, whatever happens or a save says.

### 47.1 The hidden warnings

- `WARNINGS` (seven): `priest_notes` (Brother Anselm's notes under the chapel floor, tile 84,52,
  indoors; route work: Aveline, Hobb, Bram, Mira), `shrine_carving` (under the altar slab; found
  kneeling at the stones: `atStones`, 12% x (0.5 + curious) a visit, more for a crowd or a
  betrayer), `taken_grave` (behind the chapel, 96,43; route funeral: each mourner 35% at the bus
  `funeral`), `wenna_verse` (memory: Wenna remembers on hearing god-news, seeing a sign, at the
  stones, or a morning's roll; she sings it and whoever stands within 140 px hears it),
  `child_drawing` (Pip's hideout, 82,52; found by the grown who look after him: Elda, Aveline,
  Tobias; Pip is never part of it), `waystone` (3.5 tiles outside the Bone Warden's arena toward
  the vale; found by a hunt at its edge or in its fight; no errand goes there while it lives),
  `marked_bones` (Whisperwood, 71,-5; route raid: the morning after a night raid, half the time,
  Wys or Rowan follow the pack's tracks there). Each has `weight` 1–3, `text`, `found` and
  `where` (the notice), `why` (what took each finder there) and its village news.
- The things are entities (`WarningThing`, `god_warn_<id>`: small, easy to miss; a red ring once
  found; clickable once found), never a tile change. The vale keeps its coordinates.
- **Their days** (`planDay`, each morning from day 2, once anyone has felt the god): for each
  warning, its finders and the curious (curious 0.6+) roll `LIFE_RATE` 0.07 x (0.5 + curious) x
  (0.5 + 0.2 x level) (x1.6 a named finder); at most `ERRANDS_A_DAY` 2. An errand is an entry
  (`entryFor`: the `hunt` activity at its spot, `vl: god-warn-*`, always walked) in a two-hour
  window; arriving, they find it. Lyra's errand goes to the named place nearest it
  (`lyraEntry`) and she finds it within 260 px. Anyone standing within `FIND_RADIUS` 30 px (48
  indoors) may come upon it: `NEAR_RATE` 0.02 a second x (0.5 + curious), Lyra x2.
- **Finding** (`find(e, id, how)`): fear + `FEAR_FIND` 9 x weight x (1 + 0.8 x afraid) x (1 -
  0.5 x denial), faith - `FAITH_FIND` 6 x weight x (1 - 0.6 x denial), denial = devout x
  faith/100; a thought (the minds: their own lines by their lean first, one Claude call); a
  notice and a log line (`warning`); village news `god_warn_<id>`; and a teller record: for 3
  days, when they come within `TELL_REACH` 90 px of someone in their `trusts` (awake, grown, not
  yet knowing it), they tell them (a whisper, the rumor's `heardBy`), bus `god_warning_told`.
  Then the village's own gossip spreads it by meeting (`village.spreadFast`). Hearing it
  (`credit`) moves fear +(2 + 2 x weight), faith -(1 + weight), and marks it known ('heard').
- `villageBelief()`: of the grown (not Lyra), who believes: knows a warning and fears 25+
  (`BELIEVE_FEAR`), unless a follower of 60+ faith. Bus `god_warning { id, by, how, first }`.
- **Pushing back** (only for someone who knows one): words at the stones kind -6 fear, harsh +8;
  a dream kind -5, harsh +8; an ominous sign seen +4, a wonder -3; a gift -5 to the devout, +5 to
  the afraid. The god never unmakes a warning.

### 47.2 Backstories

`BACKSTORIES` for every grown person and Lyra (none for a child): `line` (from LORE §6),
`need`, `want`, `good`, `bad`, `lean` (desperate, devout, proud, afraid, ambitious, curious),
`bent` (each 0..1: how they find, fear, deny, plan, follow) and `trusts` (grown people only).
The card shows "Who they are · <lean>" (closed by default). Claude's prompts for finding,
betraying and the burning carry it.

### 47.3 Betrayal

- **The motive** (`motiveOf`, never shown): 0.55 x ambitious + 0.6 x fear/100 x (0.5 + afraid)
  + 0.12 a warning known (to 4) + 0.15 a grudge (kin dead on a hunt, a gift all taken back; to
  3) + 0.25 x strength (to 1.5) + 0.1 x proud - 0.5 x devout x faith/100 - 0.2 x faith/100.
  Strength = share/100 + 0.25 a great one killed + 0.1 a soul; under `STRENGTH_MIN` 0.25 nobody
  plans it. Only a grown follower, believer or lapsed follower (never Lyra: she lives for
  herself; never a child), not hunting, not exposed.
- **Forming** (each morning at 8, one plan at a time): the highest motive at `CLAUDE_BAND`
  0.45–0.8 asks Claude (`betray|stay`, quick tier, the minds' budget); above it or offline at
  `PLOT_AT` 0.6, the game forms it. A plan whose motive falls under `ABANDON_AT` 0.3 is dropped.
- **Stages**: `brooding` (day 1) → `gathering` (day 2: an errand to a warning they know, "looking
  at … again"; allies chosen: Claude names up to two from the five likeliest, bounded to them;
  offline the afraid who know, not the devout faithful; that evening they call on them) →
  `armed` (day 3: `wardOf` "a charm of iron and salt at the neck") → `moving` (that night, 1–4)
  → `fight` (within 120 px of the shrine) → done (`won`, `failed`, `spent`, `abandoned`,
  `lost_nerve`, `gone`).
- **Tells, never a meter**: a dream refused (`refuseDream`: "I dreamed nothing", no faith moves,
  the log "woke, and said nothing of your dream"); a lie at the stones (`lie`: Claude is told the
  plan and lies in character; offline `LIES`; the thought shown is `LIE_THOUGHT`; the game moves
  no faith and takes no decision); the errand to a warning; calling on an ally; the ward on the
  card. The log and notices never name the plan.
- **The fight at the stones**: the stones' hold = `HOLD` 50 + 30 x level + 5 a loyal follower
  (to 6). The betrayer strikes while within 60 px and not stunned: `STRIKE` 0.5 + 2.5 x share +
  1.5 a kill + 0.8 a soul + 0.7 the ward + 0.4 an ally standing, a second. Their fight health =
  maxHp x (1 + 1.5 x share + 0.25 a kill) (shrinks at once when the god takes the gift back).
  Defenders (`callDefenders`: followers of 45+ faith, not plotting, not hunting, woken, walk to
  the stones: `vl: god-defend-*`) within `DEFEND_REACH` 90 px harm them `GUARD` 0.8 + 4 x share +
  1.5 a kill a second (x1.3 strength); an ally standing pins one (half the harm; beaten back at
  40%). Signs within 240 px: `SIGN_HIT` (bolt: 5 s stun and 22% of their health; statue 2–2.5 s;
  wind 1.5 s; crows 1 s and each ally 50% to flee; the light 3 s; candles 0.5 s).
  `YIELD_AT` 25% of their health: they yield (`failed`); `STONES_MAX` 50 s: they are spent
  (`spent`). Either way: exposed (`betrayed`: faith 0, refused, never decides to follow again),
  allies frightened, renown +10, news `god_betrayed`.
- **The god's death**: the hold at 0 → `god.fall({ by })`: `god.ended`, the world stops
  (`stepsPerFrame` 0; `god.update` returns; nothing can be given, sent, dreamed or signed), the
  shrine broken, a save (`fallen`), bus `god_fallen`, the ending card ("The stones are broken":
  Begin again, Look at the world; ✕ and Esc close it). A save with `ended` loads to the ending.
- Measured: see reports/r18_step5.md (a 25% betrayer fails against a level-3 god even alone; a
  100% vessel of three great ones with a soul breaks a level-4 god in about 25 s unless the gift
  is taken back and followers stand).

### 47.4 The temple destroyed, and the god with no shrine

- **The evening's question** (`check`, once a day between 17 and 21; `REST_DAYS` 2 after one):
  with a warning found, `villageBelief().ratio` at `GATHER_RATIO` 0.5+ and the believers' average
  fear at `GATHER_FEAR` 30+, the leader (Aveline, else Rowan, else Alder, if a believer; else
  the most afraid) decides: score = ratio + fear/100; Claude in `CLAUDE_BAND` 0.85–1.25
  (`burn|wait`), else the game at `BURN_AT` 1.05.
- **The crowd** (`crowdIds`): the believers, grown, never Lyra, not hunting, not plotting; at
  most 9. **Gather** at the chapel (`GATHER_SECONDS` 50; a notice, the red box with Look and Call
  your people) → **march** up the Crown path (`vl: god-burn-*`, walked) → **burn** when half are
  there: the stones - `BURN_RATE` 0.9 a burner a second x max(0.2, 1 - 0.15 a defender); nerve
  100 - 1.5 a defender a second; signs within 260 px take nerve (`NERVE`: bolt 35, light 25,
  statue 12–15, crows 12, wind 6, candles 5) and frighten; kind words at the stones to one of them
  (`onWords`) take 8 nerve and send them home (0.35 + 0.3 devout - 0.2 proud), threats harden.
  Nerve under `BREAK_AT` 30, or `BURN_MAX` 120 s: they go home (`god_burn_failed`). The crowd
  does not pray at the stones.
- **The stones fall**: `god.shrineless`, `shrine.broken` (fallen, cracked, smouldering), might to
  the lower cap, what lay on the stones burned, the crowd's fear eased and faith down, the
  followers grieve, news `god_shrine_burned`, bus `god_shrine_fell`. **A god with no shrine**:
  `levels.info` held at `SHRINELESS_LEVEL` 2 (pool, share, people, dreams, might's cap), the pool
  at most `SHRINELESS_POOL` 45 (gifts already out are kept), no pilgrims (`faith.entryFor` null),
  nobody "at the stones" (`atShrine` false: no words), no signs (`reason: 'shrine'`), no
  offerings; dreams still reach them. The HUD says "No shrine: held at level 2…"; the broken
  stones' card says how to win a place back. Not a loss: the game goes on.
- **Winning back a place** (`setSeat`, bus `god_seat`): a **new altar** (`maybeAltar` each
  morning 7–9: the most devout follower of 55+ faith who does not believe the warnings, 30% +
  20% x devout, 80% if a dream asked: `onDream` reads altar, raise, build, place, shrine,
  stones; they work by their door 10–13 and an `Altar` stands, `god_altar`); a **statue claimed**
  (the green's or the chapel's, `STATUE_COST` 20 might, a follower needed: its card); or the
  **old stones raised again** (`askRaise` on the broken stones' card: followers of 45+ work there
  9–17, `RAISE_RATE` 0.25 a worker a second to 100). An altar or a statue is the **seat**: a
  place `god_seat` where pilgrims pray (`faith.entryFor`), words are heard (`atShrine`), and the
  limits lift; the raised stones are the shrine again.

### 47.5 The mind

One call each, bounded by the game, offline rules first: a warning found (the minds' thought),
deciding to betray (`askChoice`), choosing allies (`askAllies`, ids from the list only), the lie
at the stones (the words; the game decides nothing moves), the village deciding to burn
(`askChoice`). All go through the minds' per-minute budget.

### 47.6 Saves

`god.serialize()` adds `warnings` (found, who knows what, errands, tellers), `betrayal` (plans,
the exposed, grudges), `uprising` (the burning, its history, the raising, the altar plan),
`shrineBroken`, `shrineless`, `seat` and `ended`. A plan saved mid-fight goes on from the walk;
a burning saved mid-way is over. A step 1–4 save has none of it: no warnings, no plans, the
stones standing. A child in any of it (a finder, a teller, a plan, an ally, a crowd) is dropped.

### 47.7 What later steps build on

Step 6 (possession) reads `god.ended`, `god.shrineless`/`god.seat` (where the god is), the
exposed betrayers, and `warnings.knows(id)` (who would know what the god is when it wears
someone).

## 48. The god game, step 6: taking a body (round 18; the author: "I have an objective that I will take someone's body and live as them. That objective is not needed to be known to them"; "if someone kills every boss and I try to take over his body but he doesn't have full belief in me, or he carries something that wards him, I would be unable to enter his body: I'll get kicked out, and maybe he'll try to kill me. I'll take my power back from him instantly and try to attack him with other followers, and he may destroy the temple"; taking a body is "both": an ending scene you watch, and then you keep playing as them)

Step 6 builds what §43.7, §46.9 and §47.7 promised for it. Code: `src/god/possession.js`
(`god.possession`), the cast-out's turn and sending followers against a person in
`src/god/betrayal.js` (`turn`, `roused`, `sendAgainst`, the road fight), the view in
`src/god/view6.js` (mixed into `GodView`); `god.living` (god.js) and `godEye(game)`
(focus.js: a god game and not living) where the god's eye was assumed: the game loop
(`game.update`: a living game steps the world once a frame, the stranger's way), the HUD
(spellbook and sheet), `ui.syncInputEnabled`, `ui.onLiving`, the menu, notices, the sheet,
the input's mouse, the renderer's zoom, Settings; `village.js` and `village_prompt.js`
(`wearing`). Never a child, whatever happens or a save says.

### 48.1 When the god can try

- `canTake(e)`: a grown person the god's faith reaches, alive, not down, not on a hunt, with
  `hunts.vesselOf(id).vessel` at `FULL_VESSEL` 100 (all eight great ones, 12.5 each; fix round 1: any follower, with a risk below it, §51.18), while no
  betrayer fights at the stones and no crowd burns them, and the god has taken no body yet and
  is not pouring itself out. Reasons: `vessel`, `child`, `busy`, `hurt`, `danger`, `taken`,
  `pouring`, `dead`, `ended`.
- **What a full vessel means is shown, never the faith number**: the card's vessel bar, under
  it "At 100% they could hold you. N great ones more", and at 100% a note ("A full vessel: their
  body could hold all of you. You can enter only if they believe in you wholly and nothing they
  carry wards them…") with **Take this body**; the HUD's power box names every full vessel.

### 48.2 The attempt (the game decides; `judge(e)`)

- **Full belief**, every one of: stance `follower` (`stance`), faith at `FULL_FAITH` 90+
  (`faith`), fear under `FEAR_MAX` 25 (`fear`), no doubt from the warnings: knowing any warning
  with fear at `DOUBT_FEAR` 10+ (`doubt`), and no plan, alliance, exposure, betrayal or cast-out
  before (`plot`).
- **Nothing wards them** (`wardsOf(e)`, shown on the card as "Carries"): a betrayer's iron and
  salt (§47.3); a sharp follower's own charm (`SHARP_WARD`: curious 0.6+ who know a warning);
  Mother Aveline's blessing (`BLESSING`: each morning at 7+, once she knows a warning and is not
  a devout follower of 60+, she blesses herself and those she trusts, for `BLESS_DAYS` 3).
- `attempt(e)`: the world pauses; their last thought (the minds: their own line by the verdict
  and their lean, one Claude call); the view's pouring scene (`POUR_SECONDS` 4.5, every key
  held); then `resolve()`. Saved mid-pour, the verdict stands and is resolved on load. Bus
  `god_possess { phase: 'pour' }`.

### 48.3 Success: the dawn, then living as them

- `succeed(e)`: `possession.taken` (the person, the day, the great ones, the gift), the log, a
  save. **The dawn** (`endingLines`, offline, from everything that happened): the village at
  dawn, the person waking in their home with the god behind their eyes, their grown kin (or
  nobody), children left asleep, Lyra at her bench knowing nothing, the faithful who will find
  the stones quiet, the eight great ones, a kin who knows the warnings watching, one who threw
  the god out before; Claude may add two or three closing lines (one call, the minds' budget).
  "Live as <name>" (or ✕, or Esc) wears the body.
- `live()` / `wear()`: the clock to 6:00 (if not already morning) and the person at home; the
  presence's own methods removed (`game.player` is the stranger's `Player` again): their name,
  `spriteKey`, position; the stat pipeline re-based on their body (`stats.manage(p, base)`:
  their health with the vessel, their might with the road's weapon (`gearFor`), armour, pace);
  the gift at full strength: a weave in weave slot 1 (shape and essences unlocked) with
  `magicPower` 3 (100%'s harm), a body gift through the `god_body` source (speed x1.75, regen 6.4
  a second, damage dealt x3.5). The worn person (`_worn`) stays in the world for everyone's
  records: hidden, never solid, silent (`say` is a no-op), carried where the body is.
- **The god's eye and powers are gone** (`godEye` false): the stranger's HUD, keys, panels,
  sheet, Spellbook, map and menu; the god's screen hidden; `canEmpower` refuses (`living`);
  `god.update` runs only the gifts others still carry (`use`), the village's god-news, and
  `possession.update`: no pilgrims, prayers, dreams, signs, offerings, hunts, warnings, plans or
  burnings while the shrine is quiet. The stranger's story stays down (quests, the director,
  missions, Lyra's barks, companions, the bosses' arenas, stranger XP).
- **Noticing** (`noticers()`: grown kin x `NOTICE.kin` 12 a morning, people they trust or who
  trust them 8, anyone else who knows a warning 4; never a child): each morning +w x (1 + 0.25 x
  warnings they know); within `NEAR` 90 px +0.12 a second; the first meeting of a day +3 and a
  word to your face (`NOTICE_LINES` by stage, one Claude call through the minds). Stages at 20
  `uneasy`, 50 `wary`, 80 `knows` (a toast and a log line; at `knows` fear +20 and +15 noticing to
  those they trust). Talking to them (`talkNote`): offline, a noticer's line first; Claude's brief
  says who you are to them (`wearing`, never "the stranger") and how you seem. Bus `god_notice`.
- **The body dies** (`bodyDied`, from `survival.die` before the stranger's death modes): the
  person is dead for good (`murder.die`, cause `god_body`: a body, a funeral, grief), the god is
  flung back into its stones (the presence again, its screen, its pace, a save); no memorial, no
  Past lives. It may try another full vessel. Kept in `possession.lost`.
- Saves: `possession` (taken, worn, the ending, noticing, blessings, cast-outs, the lost, the
  body's place and health). A game saved in a body loads in it (`begin` wears it; `ui.onGameStart` →
  `onLiving`); saved at the dawn, it loads at the dawn.

### 48.4 Cast out

- `castOut(e, causes)`: the take-back, total (`god.take(e, 0)`), faith 0, `refused`,
  `betrayed`, fear +40, the log ("threw you out (their faith is not whole)…"), the cast-out
  scene (Look; back to the stones), and `betrayal.turn(e)`.
- **Their move** (`turn`): a plan with `castOut`, the ward if they carry one, allies chosen
  offline (`rankAllies`, ≥ 0.45, at most two). The rule: if they know a warning and one has been
  found, `rouse`, else `strike`; with Claude, one call (`strike|rouse`) may change it while they
  have not met anyone yet. **Strike**: moving at once (day or night). **Rouse**: `ROUSE_HOURS`
  1 on the green (`vl:god-rouse-*`); then every grown person (half the far ones) hears each
  warning they know and fears +12 (not the devout faithful), the village may gather to burn
  (§47.4, `U.gather`, if two or more believe), and they move.
- **Shaken** (`SHAKEN` 0.5): the great ones' part of their strike and fight health counts half
  in this fight. A cast-out gives up only after half a day on the road.
- **Sending followers against a person** (`sendAgainst(e, target)`; the card of the one who
  turned lists your followers, a follower's card lists the ones who turned under "Send
  against…"): a grown follower (never a child, never Lyra), not plotting, not on a hunt, not
  already sent. They decide (`willAgainst`: faith, share, kills, the watch, devout and afraid,
  fear, the target's strength, kin -0.35, trust -0.15, wounds); offline at `CHASE_GO_AT` 0.6, Claude
  in `CHASE_BAND` 0.35–0.95. Going: an entry to where the target is (`vl:god-chase-*`, re-routed as
  they move). **The road fight**: within `DEFEND_REACH` the fight opens where they meet; the one
  who turned stands to fight (`-held`); chasers harm as defenders x `CHASE_HARM` 2; the betrayer
  hits the nearest chaser back (strike x `HIT_BACK` 0.5 a second; at 35% they break and run);
  signs land on the road fight as at the stones. Both outcomes: beaten to `YIELD_AT` they yield
  (exposed, as §47.3), or they reach the stones and break them: `god.fall({ how: 'cast_out' })`,
  the step 5 ending ("would not let you in, and knew you after…"). Bus `god_chase`.
- Measured headless (see reports/r18_step6.md): alone, or against one follower, or three weak
  ones, a full vessel breaks a level-5 god's stones in 25–35 s; three strong followers, or two
  and two bolts, or three and a bolt, beat them back on the road.

### 48.5 The mind

One call each, bounded, offline first: the person's last thought before the attempt; the
dawn's closing lines; a noticer's word to your face (once a day each); the one who turned
choosing strike or rouse; a follower deciding whether to go after them. All through the minds'
per-minute budget; the game decides every outcome.

### 48.6 Saves

`god.serialize()` adds `possession`; `betrayal` adds `chases`. A step 1–5 save has none of it:
no body taken, nobody cast out, the god's eye open. A child in any of it (the body, a noticer, a
cast-out, a blessing) is dropped.

## 49. The god game, step 7: houses and families (round 18; the living village, part 1; the author: "Make houses, make families, make relationship networks; people work for something, for a goal. Their goal is to wake up the next day and live"; "change the housing experience and the family dynamics and also the links between villagers"; "A villager's day should run by the game's rules, without AI; the AI is the brain, the thinking pattern, when something goes wrong and when they think")

Steps 7–10 are the living village the god game stands on. Step 7 builds homes, households,
families and the bond network. Code: `src/god/households.js` (`god.households`),
`src/god/households_data.js` (the flames, their houses, stores and threads; public words only),
`src/god/threads.js` (family threads and their turning points), `src/god/kin.js` (the bond
network over the village's own graph), the view in `src/god/view7.js` (mixed into `GodView`).
Never a child harmed, empowered, sacrificed or taken by any of it; Lyra is counted under her
parents' flame and lives for herself (no thread makes her choose; she never takes an orphan in;
her own side of a bond is her mind's).

### 49.1 Homes and households

- `HOUSEHOLDS` (LORE §5's flames): Ambrel (the chandlery: Hobb head, Wenna, Lyra), Thornbury
  (the Ember Kettle: Elda, Pip under her flame), Ironhand (smithy), Vale (the guardhouse, the
  Moot's post), Fennick (herbalist, rented), Reed (farmhouse: Tobias, Tansy), the chapel (kept
  for the village), Hale (Gale's Goods), Coll (the dye-vats cottage) and Morrow (Hess, lodging
  there: two flames, one roof), Ashby (Alder head, Petra, Tilly), Dell (the net-shed), Pike
  (Weavers' Row: Wys, who sleeps at the guardhouse (`sleeps`), under Nan Pike's flame: she and
  his sisters are background `kin`, Nan the `headKin`), and two background flames with no one the
  game shows (`bg`: Holloway, Tolley). Background kin eat `kinEat` (Pike 2.8, Holloway 2, Tolley 3).
  The Wayhouse stands empty (`EMPTY_HOUSES`).
- A household: `head`, `members` (entity ids), `sleeps`, `kin` (named background folk), `tenure`
  (owns, rents, keeps, post, lodges), `store` (coin, food in days of meals for one, firewood in
  days, repair 0..100, tools, things), `income` (coin a day from their work now: **a seam for
  step 8**, whose work and trade fill and empty the purse instead), `gone` (who died under it),
  `joined` (flames joined into it), `adopted`.
- `ensure()` (begin, each morning): every grown person in exactly one household (a new villager
  goes to their home's flame or a new one of their own; a child goes with a parent or whoever's
  flame they are under); `fixHead` passes a lost head's flame to the spouse, else the eldest grown
  member (Lyra only if nobody else is left); a background head (`headKin`) is kept.
- `isEmpty(h)`: nobody left under the flame (not a background flame, no living member, no kin).
  Its standing is `empty`; it neither eats nor earns; its card says "Nobody lives under … now",
  who is gone and where the children went.
- `roleOf(id)`: head, spouse, partner, child, ward, grown child, parent, dependant (the old in
  `FRAIL` and the sick), member, lodger (a lodging flame's one member; before head). `dependants`, `grown`, `children`.
- **Each morning** (`keep`, offline): eat (`eaters`: grown 1, frail 0.8, child 0.6, background
  kin 0.9), burn firewood (1, 1.5 in rain or snow), the roof wears (0.6, 2 in a storm), earn
  `income` (a background flame always; with none of its people fit to work, 40% while background
  kin are left (Nan's loom), else nothing; half while a grief is raw), buy firewood up to 3 days,
  food up to a week and a day (`FOOD_PRICE` 1), firewood up to 6 (`WOOD_PRICE` 1), and mend the roof
  (`REPAIR_COST` 18 for +30) when under 55 and the purse allows.
- `standing(h)`: **desperate** (food under 1.5 days, or no coin and under 3 days, or no fire and
  no coin), **struggling** (food under 4 days, firewood under 2, the roof under 35, or coin under
  6), **comfortable** (5+ days of food, 40+ coin, the roof 65+, firewood 5+), else **getting by**;
  a sick member with under 20 coin drops it a step. A house that falls to struggling or desperate
  is a moment; two desperate mornings send the head to the stones (`toTheStones`: faith's
  `seekDay`). `needs(h)`: food (under 5 days), firewood, repairs, the sick, coin. Incomes are set so a
  steady village stays steady (tested over 21 mornings); the Reeds and the Pikes run thin.
- The seams: `deposit`, `spend`, `stock`, `draw` (food, firewood) and `needs` are what steps 8–9
  call; the bus says `god_household` for each purse change.

### 49.2 Family dynamics

- **A gift** (`god_gift`): each of the receiver's kin (`kinIds`) is proud (warmth +5, faith +3)
  or, if they fear the god or know a warning, afraid (warmth -4, trust -3, fear +4). A first gift
  is a moment ("Tansy is proud of Tobias…", or "The gift divides Alder's house…", which heats a
  quarrel between them) and one kin thinks about it (the minds, one call). Taking it back: the
  afraid are glad, the rest lose a little faith.
- **A death** (`death`, `villager_killed`, `villager_died`, or found dead): the member leaves the
  household (`gone`), the flame passes (`fixHead`), the burial costs the purse up to 6, everyone
  who grieves (`mourners`: kin, a lover, friends at warmth 65+) gets a grief thread (`GRIEF_DEATH`
  85, x0.6 for friends), a moment names the widowed and the new head. Children left with no grown
  member are taken under a flame (`takeIn`: the grown person who loves them most, kin first;
  never Lyra, never a desperate house); they sleep there (`entryFor`); their threads (griefs) move
  with them; when the old flame is out, its coin, food, firewood and things go with them; a moment
  on the new house and a line on the old ("Tansy has gone to live under the Ashby flame"). The dead
  of a step 1–6 save are placed in `gone` quietly at begin (day 0): no news, no fresh grief.
- **A follower's choice** (`god_faith`): following while kin refuse or fear (35+) divides them
  (`threads.divide`: their quarrel heats by 22, made if none); refusing while kin follow too; two
  who follow together draw closer. **One who turned on the stones** (`god_betrayal` turned): the
  faithful among their kin are divided from them; the rest stand by them.
- **A hunt won together** (`god_hunt_won`): warmth and trust +8 among those who fought, kin +4.
  One who ran (`god_hunt_fled`): those who stayed -6 warmth, -10 trust. Sent against (`god_chase`):
  the target -20 warmth, -15 trust toward the chaser. A warning shared (`god_warning_told`): trust
  +3.
- **Illness** (`fallIll`): a child or a frail elder, `SICK_CHANCE` 3% a morning (one sick a house),
  3–5 days, never fatal. A sick child sends the grown member who loves them most to the stones the
  next morning (`seekDay`), with a thought (the minds); their offering asks for the child's
  healing (`askFor`). A healing touch (`god_sign` mend, within the god's reach) breaks the fever (faith +6 for
  the house; the trip up is called off; "the day the stones were asked" only if someone had asked);
  else it passes on its own.
- **Moments** (`moment`): the household's last 60 (`momentsOf`), the god's log (`kind: 'family'`),
  a toast, bus `god_family`.

### 49.3 Family threads (`threads.js`)

- `THREADS` seeds: quarrels (Wenna and Alder over the stone; Elda and Garrick's bread war; Hess
  and Rowan over Davin; Alder and Tilly, ledgers against the forge; Petra and Alder; Corran and
  Hobb's stones score; Wys and Tilly's line in the dirt), matches (Mira and Rowan, Elda's doing;
  Hess and Sabeth joining flames, Petra's bets), a debt (Tobias owes Garrick 24 coin for seed corn
  since the sheep were taken), secrets (forty-one years, one thing each has never said; something
  of June's Tansy keeps from her father, to spare him), griefs (Bram for Hanna, Garrick for Edric).
  New threads come from what happens (`divide`, `grieve`).
- **Each morning, offline**: a quarrel's heat += the house's stress (desperate 6, struggling 3,
  comfortable -1) + chance (±4) - 2 - their mean warmth / 40 (a flared one cools 4 more); a match
  += 0.8 + 0.55 with a living matchmaker + (mean warmth - 40) / 40 + chance (1.2) - their quarrel
  / 30 (nothing while either grieves); a debt is paid `PAY_A_DAY` 2 when the debtor's purse has 12+
  (the coin moves house to house), else overdue; a secret presses 2 + stress + chance; a grief
  eases 1 (+0.5 with others in the house, +0.5 in comfort, +1.5 while raw).
- **Turning points**, each once: a quarrel **flares** at `FLARE_AT` 70 (not again until it has
  mended) and **mends** at `MEND_AT` 25 after a flare; a match is **courting** at 50 (both "sweet on") and **spoken for** at 100; a debt
  is **called** in after `CALL_IN_DAYS` 5 unpaid, or **paid**; a secret comes **out** at 100; a
  grief **eases** at 20.
- **The choice** (`CHOICES`): flare: harsh words (warmth -10 both, trust -4), cold silence (warmth
  -5, trust -8), reach out (warmth -3, heat -25); spoken: join flames (partners; the households
  merge, `join`: a lodger's flame into the house's, else the smaller into the larger; purses,
  stores and income together; members sleep there) or wait (back to 85); called: press (the coin
  the debtor has is taken; a quarrel), forgive (the debt gone, warmth +15, trust +10), wait (once: called in again, a creditor who
  waited presses or forgives);
  out: confess (trust -4, warmth +2) or found out (trust -15, warmth -6, a quarrel over "what
  they kept from him" at 45). Offline
  (`offlineChoice`): their nature (`bentOf` proud, ambitious) and the bond decide.
- **The mind**: with Claude reachable and the minds' budget free (`minds.budgetLeft`, shared with
  every god call; at most 3 in flight), ONE call per turning point, schema `{ choice (enum), thought,
  say }`; an answer outside the options is never obeyed (the offline choice stands). The game
  applies the consequences either way. The thought goes to the card (`god.thoughts`), the words
  over their head (never Lyra's). A game saved while a call is out decides it offline on load.
- Moments for mend, courting, paid and eased have no choice (one call for the words, the same way).

### 49.4 The bond network (`kin.js`)

- It stands on `village.bonds` (DESIGN §19.3, LORE §6's map): directed warmth (affinity) and trust,
  drifting with talk, favours and rumours. A bare world has its own `Bonds`. `bondOf(god, a, b)`
  names the bond: **kin** (spouse, parent, child, ward, sibling, family), **lover** (partner,
  spouse's other word, or sweet on), **enemy** (warmth -40 or under), **rival** (rival, grudge),
  **debtor** (a debt thread), **friend** (friend, teacher, apprentice, or warmth 55+), **neighbour**
  (the same house or within 14 tiles), else nothing. `adjust` moves it (bus `god_bond`); Lyra's own
  side is never moved (her mind's).
- `bondsOf(id, n)`: kin and love first, then the strongest feelings, rivals, enemies and debts
  kept in view. `kinIds`: profile family, `isKinOf`, kin bonds either way, the household.
  `mourners` also counts a teacher and an apprentice. `confidants(id)` (cached a game second): their backstory's trusted few (unless soured: warmth -30 or under, or trust
  under 35) and kin and friends with trust 75+ and warmth 45+; never a child or the dead.
  `mourners(id)`: kin, lovers, and friends at warmth 65+.
- **Bonds steer the steps already built**:
  - who is **told a warning** (`warnings.update` tells `confidants`, so a falling-out stops it and a
    new close friend is told);
  - who **comes on a hunt** (`hunts.findCompanion`: +0.45 x warmth toward the hunter, +0.1 kin; an
    enemy will not go);
  - who **stands with a betrayer** (`betrayal.rankAllies`, also the step 5 gathering: +0.2 a
    confidant, +0.35 x warmth);
  - who **goes against** a cast-out (`willAgainst`: -0.3 x warmth toward them, +0.25 x coldness);
  - who **grieves** (`hunts.die`: kin as before, dear friends -9 faith and +6 fear; the households'
    grief threads);
  - who **notices a taken body** (`possession.noticers`: kin and a partner at the kin weight,
    confidants either way at the trust weight, a dear friend at 0.75 of it; at `knows` they tell
    their confidants).

### 49.5 The view (`view7.js`)

- **A house click** (a place that `isHouse`): the household card: "The Reed house", the house and
  its tenure, the standing badge, the note, Lately (the last two moments, with a Claude thought
  marked), Who lives here (names open their cards; roles, sick, sleeps elsewhere; background kin),
  Gone, Purse and larder (coin, food days, firewood days, the roof's word, what they keep), Needs,
  Family threads (kind, who, stage, what about), Their bonds (a small drawing of the house and
  their nearest outside it), "Village bonds" (B). Two flames under one roof show both. It redraws
  only when something on it changes (no buttons rebuilt under the mouse).
- The network redraws when someone dies while it is open; the card's "Village bonds" button sits
  above the households (never below the fold at 720).
- **A person's card** (`personStep7`; none for the dead): Household (the link opens the house; role, head, standing),
  a sick note, Bonds (up to six: name, what they are, a warmth bar from the middle, the numbers),
  and the threads they are in. Hidden while speaking at the stones or choosing a gift (720 lines).
- **B**: the village's network (`openNetwork`): everyone grown and the children in a ring, families
  side by side; a line per pair that matters (kin, love, friends at 65+, rivals, enemies, debts),
  thicker for stronger, dashed when cold; a legend; click a name for their card; ✕ and Esc
  (before the card) close it. V stays Hearthvale today.
- Computer only: checked at 1920x1080 and 1280x720 (`scripts/r18_god_check.mjs`, `--step7` for
  step 7 alone).

### 49.6 Saves

`god.serialize()` adds `households` (`v`, the day, each house: flame, house, tenure, head,
members, sleeps, kin, store, income, note, gone, joined, lean, adopted, standing; the sick, the last
40 moments, the threads with their pending calls, and a bare world's own bonds). The village's
bonds are saved by the village (§19.3). A step 1–6 save has no `households`: the flames are seeded
and everyone is placed at begin. Whatever a save says, a person is in one household only; a call
out when saved is decided offline on load.

## 50. The god game, step 8: jobs and the economy (round 18; the living village, part 2; the author: "The game should try to do the mission without AI. Let's say the person who cuts wood: he has to cut wood so he can sell wood so he can get money, so he can pay his rent and buy food for his family … If there's a problem, he's unable to continue his task. Why? Now we get to the AI. The AI will be the brain, the thinking pattern"; "the AI shouldn't just be used when anything goes wrong, but also for thinking")

`god.economy` (`src/god/economy.js`; data in `economy_data.js`; the woodcutter in `woodcutter.js`;
the view in `view8.js`). It deepens §49's daily economy: the purse and larder are now filled by work.

### 50.1 Jobs as real tasks

- **Trades** (`TRADES`): 16 grown workers. `kind` decides the chain:
  - `gather` (woodcutter Oswin, farmer Tobias, fisherman Corran, hunter Hess, beekeeper Wenna,
    herbalist Mira, dyer Sabeth): wake → tool → walk → work at a `PLACES` stand → carry → sell;
  - `make` (smith Bram, apprentice Tilly, chandler Hobb): wake → tool → walk → supply (buy wood for
    charcoal; ore from the quarry; Wenna's wax) → work → carry → sell;
  - `serve` (Elda): supply the Kettle's kitchen (its own larder `kettle`, then the market) → cook →
    serve the common room (ale and meals to market, sold through the day, coin to the Thornburys);
  - `keep` (Garrick): open the shop (the market is his stock);
  - `wage` (Rowan, Wys, Alder, Aveline; a farmhand after a change of trade): be at the post, then the
    Moot (or Reed Farm) pays.
  - Every chain ends home (the coin deposited) → dues (every 7th day: rent to the landlord household
    or the Moot, a coin of dues to the Moot) → food (top the larder up to 8 days at the day's price)
    → a second job (17–20, if taken).
- **Hours**: 6:00 wake to about 16:30. A step is entered at its hour (its check and effect run then)
  and left at its end; a time jump runs the steps in order. `entryFor` gives the npc's day an entry
  for the current step (`at`, a `spot` at the stand's tile, `doing`, a `vl` key per step), so the
  steps are visible on the map; far from the god's sight the walk is skipped as for any errand.
- **Who works**: `worker` refuses the dead, presences, Lyra and every minor. `offReason`: sick (step
  7), on a hunt (step 4), the god's body (step 6), away (`away`). Children never have a chain; a child
  may be apprenticed only to `SAFE_APPRENTICE` (the dye-vats, the chandlery, the Kettle kitchen, the
  herb shop), which earns the house 0.5 a day.
- **Failure causes** (each real in the world, each stops the chain, `CAUSES`): `no_tool` (not in the
  house, or `lent`), `no_trees` / `no_resource` (the stand is empty), `weather` (rain on outdoor work),
  `road_closed` (a raid: places `beyond` the bell-reach), `pack` (Greyjaw lives and his pack runs in
  the far wood one day in three), `no_input` (no wood for charcoal, no ore, no wax), `buyer_away` (no
  buyer who takes the good is there: dead, away, sick, hunting, the shop burned), `price_fell` (below
  `PRICE_FELL` of the usual), `no_wage` (the Moot's chest), `shop_shut`, `no_food` (the market is
  empty), `no_coin`.

### 50.2 The mind

- On a failure the person stops (`state: 'thinking'`). The options are `OPTIONS[cause]`, filtered to
  what is possible now (`possible`: a lender, another buyer, an alternative good, a coin lender,
  faith for "ask the god"...). `offlineChoice` answers at once by rules (what they know:
  `mem.known[cause]` within 3 days; how poor the house is; their nature via `bentOf`).
- With a provider, the minds' budget free, fewer than `CALLS_PER_DAY` (10) today and fewer than 2 in
  flight, ONE call (`tier: 'quick'`) chooses among the same options (a JSON enum) and gives a thought
  and words; an off-list answer is never obeyed (the offline choice stands). A call unanswered within
  `REACT_LIMIT_MS`, or in flight at the next morning or at a save, is decided offline.
- `applyChoice` turns the choice into the rest of the day's steps by rules: find out why (ask at the
  Kettle or the buyer's door; `explain` from the world: the stand cut out and by whom and how many days
  to grow back, where the buyer went, why the price fell), then the rules' follow-up with no second
  call; go farther (the far stand, 80% of a day); sell something else (`alt`); borrow one (Bram lends
  iron; a neighbour with the tool); get it back; sell to someone else; wait for them; hold the goods
  (`mem.held`); sell anyway; buy what there is; fetch it myself (the smith cuts a tree); work anyway
  (the Moot owes the wage); ask the Reeve / the watch; ask a neighbour (coin, and a debt thread); go to
  the farm (from the Reeds' larder); ask the god (`households.toTheStones`); wait. At most
  `THINKS_PER_DAY` (3) stops a day; after that, home.
- **Decision points** (not failures): the dues step short (`rent`: take on a debt from Garrick (a
  step-7 debt thread), sell the family's things, ask for time (arrears; the second time the landlord
  turns it into a debt), ask the god); a trade failing 3 of the last 5 days (`failing`: go on, a
  second job at the Kettle, change trade to a farmhand); a dear price (`dear`, at most every 3 days:
  work longer); a struggling head with a child (`apprentice`, at most every 14 days).
- The card shows the trade, the task, the step strip ("Step n of N"), why it stopped and the last
  thought with the choice (`summary`).

### 50.3 The market

- `GOODS`: wood, food, tools, cloth, candles, fish, herbs, ale, each with a usual price and a target
  stock. `fair(g) = base · clamp(√(target / stock), 0.45, 3)`; each morning the price moves 60% of the
  way to it (`reprice`), and a sale nudges it; `hist` keeps 8 mornings; `trend` compares with 3
  mornings ago (±8% is steady).
- `background()` each morning: the rest of the vale (`BACKGROUND`): the net of supply and demand,
  scaled by the price (dear draws carters, cheap fewer), comes into the shop (paid at `WHOLESALE` of
  the price) or goes out (paid to the shop). The Moot takes `MOOT_IN` a day in tolls and other flames'
  dues.
- Selling: the buyer pays `WHOLESALE` (0.8) of the price; Garrick's goods go to the market, Elda's to
  the Kettle larder (up to 16 of each), the chapel's candles are paid by the Moot. Buying: households
  pay the day's price to the shop (`buy`); `households.keep` buys food and firewood this way when the
  economy is ticking (`running`), otherwise at step 7's fixed prices.
- Incomes: a house with a living worker earns by its chains (`earnsFor`); `OTHER_INCOME` pays work
  that is nobody's chain (Nan's loom, the Holloways, old Tolley, Petra); other houses keep step 7's
  `income`. Rent: `RENT` (Fennick to the Moot, Pike to the Ashbys, Tolley to the Hales).
- Ripples: the wood stock feeds the forge (charcoal) and the Kettle; a short stock makes `supply`
  fail or shrink the work; prices carry it to every household's firewood.
- The god and the great ones: `bless_fields` (+25 to the Reed field and double regrowth for 3 days);
  `god_gift` strength (×1.5 at work); a raid closes places beyond the ward while it lasts; a raid that
  takes the Kettle's stores cuts food and ale (×0.7, ×0.5) and the Kettle larder, one that tramples
  the field halves it; Greyjaw's pack (`packOut`) until he is beaten or spared.
- Steady state (tested by simulation): over five quiet weeks no house goes desperate; the Reeds and
  the Pikes run thin (the Pikes take a rent debt now and then); prices stay within ±15%.

### 50.4 The god sees it

- **Work** on a person's card (`personStep8`): the trade, the task now, the step strip, "Stopped: …"
  or "A decision: …", the last thought and the choice ("their own thought (Claude)" when Claude chose),
  held goods, good days of the last 5, the gift of strength. Updated live (`updateWork`), never
  rebuilt under the mouse. A child's card says they never do dangerous work; Lyra's that she keeps
  no trade.
- **E** (or "Village work" on a card): prices today (price, usual, trend with a sparkline, stock),
  market news, who is struggling and why (`struggling`: failed work, arrears, debts, needs), the work
  right now (every worker, their state and task; a name opens their card), what they thought. ✕ and
  Esc close it (before the card). Rebuilt only when the clock's half hour, a price or a job changes,
  and not while the mouse is over it.

### 50.5 Saves

`economy` in the god's save: stock, prices, history, the Kettle larder, places, the Moot, today's jobs
(steps, the step, what was sold and earned), memory (known causes, history, held goods, decisions,
second job, changed trade), lent tools, who is away, arrears, apprentices, thoughts, calls per day. A
thought in flight is decided offline on load. A step 1–7 save has none: prices start at the usual, the
woodcutter is placed, today's work is planned from the hour it loads (steps already past are skipped).

### 50.6 After the tester (step 8)

- Oswin's look is built when he is placed (`ensureCharacter`; the atlas builds the vale's people at
  boot); in the god's game the Tolley door is unlocked and the guest bunk is replaced by his own bed
  (`bed_oswin`), so he walks out to work and sleeps like everyone.
- Held goods (`mem.held`) go to market with the next sale of that good; food, fish and ale never
  keep (`PERISH`), and nobody holds more than 80% of `HELD_MAX`.
- A lent tool: "get it back" whenever the borrower is about; nobody borrows from the one who holds
  their own. `lentKey` survives a save.
- A good day is one that brought something home (`earned` or `sold`), whatever went wrong on the way;
  only real failure causes count toward the `failing` decision; a second job lasts a week.
- `cant_pay`: a buyer whose purse cannot cover half the sale is a failure to think about (sell to
  someone else, give credit (a debt thread the buyer owes), hold the goods).
- "Buy what there is" is offered only when there is something to buy; the Kettle cooks with the
  share of its inputs it has (the mean, not the least).
- A dead buyer buys nothing: sellers go to the next living buyer, "find out why" learns the death,
  and the coin households pay at a dead man's shop goes to the Moot.
- B and E close each other: one panel at a time. The economy panel sits at the left, leaves room for
  an open card, and notices move to the bottom while it is open.
- A child is sent to learn only from 12, to the safe master they are closest to.
- The Reeve never "asks the Reeve"; the Moot pays owed wages when its chest allows, and a card shows
  what it owes.
- Text: no doubled causes; plural goods agree ("Herbs fetch"); "the shop is full of …"; curly
  apostrophes; "little coin"; the prompt names the step; the strip says when the day's work is over.
- Work sits high on a person's card (after the actions), so it shows at 1280x720; a grown person with
  no trade says so; a person sent away or fallen sick mid-day stops working (`state: 'off'`).

## 51. The god game, the playtest fix round (round 18; the author played steps 1–7 and asked for 23 things)

Code: `src/god/great.js` (`god.great`), `src/god/prowess.js` (`god.prowess`), `src/god/ask.js`,
`src/god/raid_chat.js` (`god.raidChat`), `src/god/chatter.js` (`god.chatter`), `src/god/drops.js`
(`god.drops`), `src/god/roles.js`, `src/god/stranger_only.js`, the view in `src/god/view9.js`; changes in
hunts, raids, betrayal, possession, signs, miracles, levels, use, the boss actor and manager, kit,
npc, the pathfinder, the map's roofs. Never a child, whatever happens or a save says. Measured with
`scripts/r18_fix1_fights.mjs`; tested in `tests/r18_fix1.test.mjs`; seen in
`scripts/r18_god_check.mjs --fix1`. This section overrides §43–§50 where they differ.

### 51.1 The great ones live in their ground (item 1; replaces §46.3's single fight)

- Each great one has a zone: its arena widened by `ZONE_MUL` (Varek 1.35, Greyjaw 1.6, the Mother
  1.5, the Lake's Hum and the Bone Warden 1, the far three 1.4). The arena object is the zone (its
  brain fights in it; a hunt's edge is outside it).
- **Roaming** (`Boss.think` → `great.roam`): out of a fight it walks from point to point in its zone
  at `ROAM_PACE` 0.4, rests 1.5–5 s, walks on; outside the zone it walks back in. Never a jump.
  Greyjaw by day walks to his den and lies down there (veiled); at dusk he gets up where he lay.
- **Fighting**: any grown person in its zone who is its foe, or any blow that lands on it, starts a
  fight (`engage`: no heal, no reset; `Boss.hitMul` asks `great.provoked`). Several may fight at
  once (the manager's single `active` is not used in a god game). `kit.pickFoe` asks `b.foeOk`: never
  a child, never the presence.
- **Calm**: no foe in the zone (or one who struck it from just outside within 12 s) for
  `CALM_SECONDS` 6 → it stops where it is (`calm`) and roams again, keeping its wounds. A foe it
  felled who still lies there keeps it from calming.
- **Mending**: out of a fight `MEND_PER_HOUR` 1% of its health a game hour, the same for all eight.
- **The fallen**: anyone down in its ground with no friend fighting within 120 px for `DOWN_GRACE`
  6 s dies of it (a hunter through `hunts.die`, anyone else through `hunts.dieAlone`; the same grief).
- **The kill**: every grown person whose blow landed in its fight gets it (`hunts.creditAll` /
  `creditKill`: the vessel and `XP.great` × its level), sent or not.
- Bus: `god_great_fight`, `god_great_calm`, `god_great_dead`.

### 51.2 Roofs (item 2)

`map.drawRoofs` asks `roofView(game)` in a god game: at renderer scale `ROOF_ZOOM` 4 and over every
roof in view eases to `ROOF_ZOOM_ALPHA` 0.3; the house under the mouse, and the one a followed
person stands in, to 0.08. No tile changes.

### 51.3 The village talking (item 3)

`Chatter`: each second, two people who can talk (awake, not fighting, fleeing or supporting)
within `MEET` 34 px under the same roof (or both outdoors), not met in `GREET_GAP` 6 game hours,
greet (by the hour and their bond). With a reason they talk: news one has and the other has not (the
village's own rumor, rendered and said aloud; the hearer has heard it now; never grave news to a
child), the god (faith and fear decide the answer), a house in need, the work. Close friends and kin
may have one exchange written by Claude (`CLAUDE_DAY` 4 a day, `ask.js`). One line on screen at a
time (`LINE_GAP` 1.6 s); `log` keeps the last 80 (saved: the last 40). L opens "The village talking"
(✕, Esc, L; E and B close it). Bus `god_village_talk`, `god_village_news`.

### 51.4 Danger sense and company (item 4)

`DANGER` (measured): the Mother 40, Varek 44, the Lake's Hum 46, Greyjaw 48, the Stag 50, the Warden
52, the Shepherd 56, the Thundercrown 60. A person's strength (`prowess.strength`): level + per gift
share × (4 a fighting gift, 2.5 a ward, 2 healing, 1.2 a body gift) + relics. `will` adds
(odds − 1) × 0.35 (−0.6..+0.3), odds = the group's strength ÷ danger. `findCompanion` asks the
strongest and dearest first until odds ≥ 1.25 or `GROUP_MAX` 8 (each decides by faith, nerve, bond,
the group's size and strength). Odds under 0.55 (`tooWeak`): nobody goes ("not alone against
that"). Being given power never sends anyone.

### 51.5 Raids (item 5)

- `alarm()` on a great raid's warning and on a night pack: every grown person within `ALARM_REACH`
  70 tiles of the square wakes (children stay abed); each gifted person chooses (`standWill`: faith,
  strength, nerve, the watch, fear, wounds, kin at home) to stand (`STAND_AT` 0.55) or get clear.
  `entryFor`: standing → to the raid (`vl:god-raid-*`), clear → home and in. `npc.perceive`: one who
  stands fights raiders.
- A great raid's first goal is the town square (`G.center`); after `CENTER_SECONDS` 25 there it turns
  to its prize. Raiders keep to the lanes (`noDoorways`: the pathfinder refuses doors and building
  tiles for them), spawn on open ground (they used to spawn inside walls), and re-aim when stuck.
- "Send to the raid" on any grown person's card (`sendTo`: they choose, +0.15 for being sent).

### 51.6 Fight experience (item 6); no hidden buff (item 19)

- `prowess.fx[person][foe kind]` = { seen, hurt, fights }. A boss's move or a beast's coil within
  140 px is seen (once per wind-up) and may be dodged: `dodgeChance` = 0.09 × seen + 0.02 × all seen
  (to 10) + 0.012 × (level − 1), at most 0.6; a dodge is 0.45 s sideways and back (`npc.dodgeStep`).
- Removed: step 4's champion numbers (`damageMul` is 1), the hunt's body and mending, gear stats, the
  vessel's health and might, souls' boosts. A follower's strength is their level and gifts (and what
  they carry from a great one, §51.9).

### 51.7 Levels for people; several gifts (item 7)

- `prowess`: level from 1 with no top; `need(L)` = 60L + 20L². Experience: blows on foes (0.25 a
  point, to 8 a blow), a new foe fought (6), a beast or raider killed (14 / 18), a great one
  (90 × its level). Each level: health × (1 + 0.14 (L−1)), might +1.2, armour +0.5 (from a saved
  `base`; a load never stacks). The god grants levels (`grant`: `GRANT_COST` 6 × the level reached,
  in might). Saved: `prowess`.
- `god.extra`: more gifts beside the first (`give(e, p, s, { add: true })`, `take(e, 0, power)`,
  `giftsOf`); all count against the pool, all are used (`use.js`, by power), speed from any.
- The card: "Level N" with the bar, "Make them stronger · N might", every gift, "Add another gift",
  "Take back …" for each other gift, "Carries".

### 51.8 No top for the god (item 8)

`levelInfo(n)` past five: renown 420 + 220k + 30k(k−1), pool 100 + 60k, people 10 + 2k, might
160 + 50k, dreams 7 + ⌊k/2⌋ (k = n − 5); names run on ("A dominion", "An old god", …). `POOL_MAX` is
gone (Infinity); only a god with no shrine is held (§47.4).

### 51.9 Drops (item 9)

`DROPS` per great one (a weapon, armour, a trophy, coin, a relic); laid where it fell (`GreatDrop`
entities); the nearest who fought it is given the walk (`entryFor`, `vl:god-drop-*`) and takes them up
within `TAKE_REACH` 22 px (or anyone who comes by). Weapons and armour go into the body
(`prowess.apply` reads `drops.bonusOf`), coin into the house purse, a trophy is faith and renown, a
relic +0.6–0.9 strength and 10 might. No glyph- or price-shards in a god game. Saved: `drops`.

### 51.10 Claude really answers (item 10)

`askClaude(god, …)`: the provider's own deadline + 5 s (claude.ai quick 25 s, your own key 90 s; was a
fixed 20 s), a page still "starting" waits `START_WAIT_MS` 4 s for claude.ai, JSON pulled out of text,
every result `{ by: 'claude'|'offline', why }`, calls counted per in-game day (`claudeLedger`). Words
at the stones, dreams, the raid chat and the village's Claude exchanges use it; every answer shows
"Claude answered" or "Offline rules · <the Settings' own words for why>".

### 51.11–51.13 Miracle names, the bolt, Lyra

- 11: a miracle is named by the compiler's `autoName` (the Spellbook's naming); the composer has no
  name box; the same parts again get II, III.
- 12: the bolt ("A bolt from the sky") strikes whatever is under the point: an actor within 20 px (a
  person 40% of health, a great one 3%, through `combat.damage`), a house, a tree, or the ground.
  Never a child.
- 13: no Lyra-only rule: she can be sent, follows at `DECIDE_AT`, prays in `PRAY_HOURS`, offers, plots,
  joins a crowd, heads a house, takes a child in; her bonds move; signs and gifts move her as anyone;
  no Weave bolts of her own in a god game; `murder/lyra.js` (weighing deaths against the stranger)
  stands down. Her own voice and backstory stay.

### 51.14 A betrayer's reasons (item 14)

`betrayal.reasonsOf(e)`: what they have seen (each warning they know), their fear, their want (their
backstory), what it cost them (a kin dead on a hunt, by name; a gift taken back), their strength. Kept
in the plan (`reasons`, saved), in their memory (`god.remember` / `memoryOf`, saved), in their thought,
in the lie's thought, and in every Claude brief about them (words at the stones, the minds).

### 51.15 The Bone Warden's gate (item 15)

`GATES.bone_warden`: the ruins gate. While a hunt for it travels and the gate is locked: a member who
carries the ruins key opens it; else, if the bandit chest holds the key and no living great one's
ground covers it, the leader fetches it (villagers now carry an inventory); else they force the rusted
lock (`FORCE_SECONDS` 15 at the gate). Then on to its ground.

### 51.16–51.18 Souls, loyalty, possession

- 16: no soul is offered or taken by followers; a great one is killed outright; an old save's souls are
  let go.
- 17: at the stones each defender weighs faith against the bond (`loyalty`: faith/100 + 0.2 share −
  0.7 warmth − 0.35 kin + 0.15 the faithful): strike (`STRIKE_AT` 0.55), refuse (stand aside, said
  and logged), or zealot (`ZEALOT_AT` 1.05 and faith 85+: harder, and may strike a yielding friend down).
- 18: `canTake` needs no full vessel; `vesselRisk` = (100 − vessel)% × 0.9; a failed roll is
  cast out (`vessel`) or the body breaks (`body`: they die, the god falls back). The card shows the risk.

### 51.20 Roles (item 20)

`roleOf`: front (a fighting gift), healer (healing, no fighting gift), warden (a ward, no fighting
gift). A healer or warden near a fight takes the npc's `support` mode: behind the most needy friend,
never within `KEEP` 90 px of a foe. A healer's touch every `TOUCH_GAP` 1.4 s mends the most hurt
friend within `TOUCH_RANGE` 130 px (and lifts the downed); a warden wards the most pressed friend.

### 51.21 The stranger's story is silent (item 21)

`ui.toast` asks `strangerOnly(game, …)`: in a god game (not in a body) notices keyed or worded for
the stranger (their birthday, a letter, their house or room, promises to them, Lyra's companionship)
are dropped; `ui.personSays` is only a bubble; the calendar keeps no "your" birthday; Lyra's parting
stands down.

### 51.22 The raid's group chat (item 22; replaces §46.5)

Boss talk is gone (module, card, calls; an old save's `bossTalk` is ignored). `RaidChat`: the
raiders who are people (`TALKERS`: bandits) and the villagers there (standing, fighting, or keeping
clear near it), never a child. One message (`MAX_WORDS` 240) → one Claude call for all
(`{ answers: [{ id, say, mood }] }`, bounded: only those there; only a raider may "break"; a villager
"heart", "fear" or "hold") or each one's offline line; shown one at a time (`LINE_GAP` 1.8 s). A
raider who breaks goes home; heart: faith +4, fear −4 (and someone keeping clear may go out); fear:
fear +6, faith −3. `MAX_PER_RAID` 4 messages, `DAY_CAP` 12 calls a day. Opened by "Speak to the raid"
on the raid box or a raider's card.

### 51.23 Many sent (item 23)

`canSend` no longer refuses a great one already hunted: a person who says yes joins the hunt out for
it (`join`), in whatever phase.

### 51.24 Claude calls per in-game day (budgets)

The minds (6 a minute), work (10 a day), the raid chat (12 a day, 1 a message), the village's
exchanges (4 a day), and the player's own acts (words, dreams) as they come. Small talk and greetings
never call Claude.

### 51.25 Saves

`god.serialize()` adds `prowess`, `drops`, `chatter`, `memory`, `extra` (gifts), and `betrayal.deadKin`;
drops `bossTalk`. Older saves: everyone level 1, no drops, no talk log, souls let go, gifts kept.
`great` (each living great one's health and place) and `raids.on` (a raid on when saved: the same
band is warned of and comes again after the load) were added after the tester's play (§51.26).

### 51.26 After the tester's play

- **Lyra dies like anyone in the god's game**: `murder.die` takes her (and anyone with a profile
  living in the vale there, such as the woodcutter) as a villager; one death, one grief. Her old
  companion judging of the stranger (`autonomy.recordDeed`) is silent, and she never takes an
  explore, patrol or guard directive there (a villager's day; she walked into the Mother's ground).
- **Saves**: great ones' wounds and places (`great`), a raid in progress (`raids.on`); the woodcutter
  made after a load gets his level and, if he died, his body (`murder.restoreBody`).
- **Raids**: the warning wakes everyone; those with power choose (one line says who stands and
  who keeps clear); everyone else, every child too, keeps indoors awake (`side: 'hide'`, never sent).
- **Children** in a great one's ground run out of it at once.
- **Danger sense** (measured): strength = 0.5 × level + 0.01 × level² + gifts (a fighting gift 5, healing 4, a ward
  3.5, others 1.5, by share) + relics; a group with nobody to heal or shield counts 0.75 of its sum;
  `DANGER` 44–58; a group under 0.9 of the danger does not set out. The fight table's group E
  (about 55) goes against every great one; D (31) against none.
- **The fight at the edge**: someone who struck it in the last 12 s, is within 140 px of it, or is
  in support is never "shut out" of its ground (great ones fight at their edge).
- **Words**: nothing offers speaking to a great one; Varek leaves things "where he yielded"; the
  pour and the ending count the great ones the body really held; the HUD shows the worn body's
  level; the yield is told before a zealot's blow; an offline thought says why; raid chat lines
  never repeat in a raid; miracle blurbs in plain words; titles never stand for names.
- **Stranger notices**: birthdays, deeds, searches, missing people, cries for help are dropped
  in a god game (`stranger_only.js`); "found dead … his time had come" is not said of a death
  to a great one.

## 52. The god game, step 9: births, building and the village growing (round 18; the living village, part 3; the author: "I think about the village: it should be able to expand and build stuff, and also give birth"; and "a villager's day should run by the game's rules, without AI; the AI is the brain, the thinking pattern, when something goes wrong and when they think")

Code: `src/god/births.js` (`god.births`) with `births_data.js`; `src/god/building.js` (`god.building`)
with `building_data.js`; `src/god/growth.js` (`god.growth`); `src/god/newfolk.js` (a person the
game makes: profile, placing, growing up); the view in `src/god/view10.js` (mixed into `GodView`).
Seams touched: `households.found` / `move` / `eaters` / `entryFor`, `economy.offReason` and
`fieldBonus`, `npc.currentEntry` and `npc.ownBed`, `calendar.born`, `map.drawRoofs`
(`unroofed`, `roofPart`), `occupation.burn(…, { any })` / `mend`, `chatter.can`, `offerings` (a
child's ask is an ordinary offering's ask). Babies and children are minors to every system
(`people.js isMinor`): never killable, empowered, sacrificed, offered, sent, taken, possessed or put
in a fight, by any system, old or new; nothing ever harms a baby, and no birth goes wrong for the
child. Tested in `tests/r18_god_step9.test.mjs`; numbers by `scripts/r18_step9_sim.mjs`; seen in
`scripts/r18_god_check.mjs --step9`.

### 52.1 Births (`births.js`)

- **Couples** (`couples()`): two grown living people with a spouse or partner bond (step 7's
  bonds; joining flames sets `partner`), or a man the game shows and his wife under the same
  flame whom it does not (`BG_SPOUSE`: Oswin and Nell Tolley, 24). The one who can carry is a
  woman of `CARRY_AGE` 18–44 (`SEX`; a person the game made carries `profile.sex`). A pair where
  neither can carry (Hess and Sabeth; anyone past it) may **take in** a foundling instead; a pair
  both past sixty has no decision to make.
- **The decision point** (`decide`): a couple comes to it now and then (a third of the mornings,
  not within `DECIDE_GAP` 6 days of the last, not while trying, with child, or within
  `AFTER_BIRTH` 1.5 years of a birth, not while either is on a hunt or worn by the god). `weigh`
  (offline): 0.45 + the house's standing (comfortable +0.25 … desperate −0.7) + food's price
  ((1 − price) × 0.4) − crowding (`room`: members, background kin and those due against
  `building.capacityOf`) − age (38+ −0.2, 42+ −0.4) − sickness − weakness − grief (a grief thread
  of 40+) − danger (`growth.danger` × 0.35) − fear − the children they have (0.12 each, 0.25 for a
  small one) + 0.15 with none − `growth.pressure` × 0.3, ± nature. Choices (`CHOICES`): `try`,
  `ask_stones` (a follower with faith 40+, not shrineless), `wait`; or `take_in`, `ask_stones`,
  `wait`. Offline: under 0.5 wait; else a follower of faith 50+ asks at the stones, else try (or
  take in). With Claude reachable, the minds' budget free, under `CALLS_PER_DAY` 4 today and under
  2 in flight, ONE call (`askChoice`, a JSON enum) chooses among the same options; an off-list
  answer is never obeyed (the offline choice stands). The thought goes to the card and
  `god.thoughts`; a moment on the house. A call out when saved is decided offline on load.
- **Trying** lasts `TRY_DAYS` 8: each morning `CONCEIVE` 0.3 (doubled when blessed, halved when
  desperate). **Asking at the stones**: the follower goes up (`toTheStones(e, 'child')`) and, at
  their prayer, leaves a candle with the ask `{ kind: 'child' }` (`ASK_KINDS` has `child`).
- **The blessing** (no new power): the god takes that offering, or lays a healing touch (`mend`)
  on either of the couple: `bless` marks them (the chance doubles; the birth goes easy), and a
  healing touch on a weak mother ends her weakness. The god cannot make a child.
- **The pregnancy** (`conceive`): due in `CARRY_YEAR` 0.75 of a year (9 days at 12 a year); on both
  their cards ("With child: due in N days (day D)"; "… is with child by them"), the house card and
  the village view.
- **Labour** (`startLabour`, the due day from 6:00): the attendant is the healer (Mira, or anyone
  carrying a healing gift), else Petra (the old midwife), else a grown neighbour or kin
  (`entryFor`: "attending … labour" at the house; the mother abed; the father by the door). Hard
  (`HARD_CHANCE` 0.12, ×1.5 with no healer or midwife; never when blessed): the labour runs 9
  hours, not 5. The name: `nameChoices` (a dear one gone from the house, a `REMEMBERED` name of
  their own dead, then `NAMES` nobody here carries); one budgeted call may choose among them.
- **The birth** (`birth`): `born_N`, a profile from `newfolk.makeProfile` (sex, the father's or
  mother's family name, looks that run in the family), placed in the house; `calendar.born`; a
  household member; a cradle (`cradle_<id>`, a cot on free floor inside the house: never on or
  moving an object); kin bonds (parent and child tags and warmth; grandparents `family`; brothers
  and sisters `sibling`; the parents' `profile.family.child`). The house pays `BIRTH_FOOD` 3 days
  of meals and `BIRTH_COIN` 4 (to the healer's or midwife's house); the mother rests `REST_DAYS`
  4 (a hard birth: weak for `HARD_REST` 7) (`restingWhy`: economy's `offReason` 'resting'; her
  work entries become rest at home). A baby eats 0.3 (`eats`), a child 0.6. A moment, a toast, the
  log, a rumour (`birth`), one quiet thought for a parent (the minds).
- **Foundlings** (`takeIn`): two days after a couple chose to take one in, a child of 1–8 comes
  up the road from Brindlecombe or Saltmere with a name of their own, under the couple's flame
  (`ward` / `family` tags; `adopted`).
- **Growing up** (`newfolk.refreshPerson`, each morning and on load): age from the birth day
  (`ageFrom`; the calendar agrees: `born` saved with it); stage `baby` (0–1: asleep in the cradle
  all day), `small` (2–4: at home), `child` (5–12) and `teen` (13–15: the square and the lanes,
  home at the bell), then grown at 16 (Tansy's road; a day of their own); a new look per stage
  (`tiny`, `child`, `teen`, grown builds; a new sprite key). A baby or small child holds no
  conversation (`chatter.can`).

### 52.2 Building as chains of steps (`building.js`)

- **Kinds** (`KINDS`): a house (7×7, wood 30, stone 16, thatch 10, coin 6; stages marked, frame,
  walls, roof; work 1, 3, 4, 3 builder-days; 3 beds), a rebuild (a burned house: cleared, frame,
  roof), a repair (the roof), a shed (4×4), a field (6×5: marked, dug, sown), a statue (1×1:
  marked, carved, raised), the shrine (cleared, raised, kindled).
- **Who decides** (`morning`): a roof falling in (repair under 22 and under 28 coin, neighbours
  help); a grown couple neither of whom heads a house (both 45 or under) wants a roof of their own
  (an empty house first, the Wayhouse first, while the flames allow; else a new house, the
  parents' purse paying, a new flame lit at the end); a house two or more over its room (an empty
  house that fits, else a new house when it has 30 coin); a newcomer lodging at the Kettle (an
  empty house, else the Moot raises one when its chest has 70, else their own at 30 coin); a house
  short of firewood builds a woodshed (24 coin, now and then); the Moot every 7th day: a field
  when food is 1.15× dear and the village 22+, a spare house when there is no empty one, 24+ people,
  120 in the chest and room; followers (faith 70+, two or more): a statue (level 2+, at most three,
  10 days apart) and, when the stones were burned, the stones raised again. A raid's bandits
  (`god_raid_took`, Varek's) fire a house near their prize (0.45; new houses too): the family
  lodges with kin (or the chapel) and a rebuild starts.
- **The chain** (`STEPS`, an hourly tick in working hours 7–16): `land` (`findPlot`: free land,
  nearest the square, tier by tier: inside the village, the rest of the vale within 60 tiles,
  then the near wilds outside the vale; `isFree`: open ground in the footprint, nothing in it or a
  tile around it or two below, no building within two tiles, not water, no great one's zone (+4
  tiles), not within 12 tiles of the stones, no god's entity, no other plot, not the square, a
  lane, a road, a camp, the ruins, the lake, Reed Farm, the quarry, the glade or the hives); a new
  flame past the Wellstone's 41 (`flamesNow`: 38 + the households now − the households at the
  start) stops it; `coin` (60% of what is left to pay; the stakes and the builder's due paid now);
  `wood` (bought at the market at today's price: `economy.stock`); `stone` (a day's carting from
  the quarry by a builder; the quarry is the Mother of Slimes' pools); `thatch` (from the Tolleys,
  24 bundles a week, 0.6 coin each; or straw from the Reeds at 1); `hands` (`pickBuilders`: a
  builder by trade, the house's own grown folk, followers for the god's works, then neighbours and
  kin who help for the bond (warmth 45+) or for a wage of 2 a day; never a child, never the sick,
  hurt (under half health), resting, away or hunting); `build` (each builder a ninth of a day an
  hour, a gift of strength half again, working alone 0.6, in the wet 0.5; a stage done moves to the
  next); `move`.
- **Failure causes** (`CAUSES`, each real in the world, each stops the chain): `no_land`,
  `land_taken` (the marked ground is no longer free), `no_coin`, `no_wood` (the shop has under 8),
  `no_stone` (the quarry unsafe: the Mother of Slimes lives, or a raid), `no_thatch`, `no_hands`,
  `builder_hurt` (a builder hurt, sick, away or gone mid-build), `rain`, `raid`, `flames`.
- **The mind**: on a failure the project stops (`thinking`); `possible` filters `OPTIONS[cause]`
  to what can be done now (a lender among kin or Garrick, the coppice standing, the purse for dear
  wood, a builder not yet sent for…); `offlineChoice` answers at once by rules; with a provider,
  the budget free, under `CALLS_PER_DAY` 4 today and none in flight, ONE call (`askChoice`)
  chooses among the same options; off-list is never obeyed. `apply` carries it out: build farther
  (the next tier), share a roof (given up), go down to Brightwater (only people the game made),
  ask the Moot (coin for a burned house or a roof, a plot on the commons, a flame past the count
  while safe and fed: `wardThin`; each such flame makes a great raid 15% likelier, `raids.js`), borrow from kin (a step-7 debt thread), build smaller, ask at
  the stones, cut the wood ourselves (the near coppice), pay dear (Garrick's cart, ×1.5), go to the
  quarry anyway (a builder may come back hurt), build in timber instead, buy straw, ask the
  neighbours, send for a builder (Rook Mason comes in two days), work alone, work on in the wet,
  wait (tomorrow, or two hours for rain or a raid). At most `THINKS_PER_DAY` 2 stops a day.
- **On the map**: a `BuildSite` entity (marked ground with stakes and string, timber and stone by
  the plot, the frame rising post by post with plates and braces, then rafters and a ladder; a
  field's rows; a statue under the chisel), clickable (the project's card). At `walls` the house is
  stamped (`stamp`): wall and floor tiles on the free footprint (anyone standing there steps out to
  the door first), a door object, windows, `map.addBuilding` (`unroofed` until the roof stage,
  then `roofPart` rising from the eaves), a location (`built_N`, kind `home`). Done: the roof
  whole, beds (`bed_<loc>_<id>`, owned; `npc.ownBed` asks `bedFor`), the household moves in
  (`households.move`) or a new flame is lit (`households.found`). A rebuild mends the scorch
  (`occupation.mend`) and brings the family home; a field becomes farmland and feeds the market
  (`economy.fieldBonus` +6 food a morning); a statue joins the god's statues (`raised_N`: a sign
  can turn or move it); the shrine raised unbreaks the stones and ends the shrineless state (the
  god has its stones to speak at again; `god_shrine_raised`).
- **People's days** (`entryFor`): builders at the site (or the quarry) in working hours ("raising
  the frame (a new house for …)"); a builder's trade is off for the day (`buildingToday`:
  economy's 'building').

### 52.3 The village grows (`growth.js`)

- `population()`: the living people the game shows (babies and newcomers too); the background
  folk are counted apart (`h.kin`).
- `danger()` 0..1: a raid today 0.5, in 4 days 0.3, in 8 0.12; deaths in 6 days 0.12 each (to
  0.35); the ward thinned 0.1 a flame; a raid on 0.3. `pressure()` −1..1: food's price ((p − 1) ×
  0.8), the share of houses struggling or desperate (× 0.6 − 0.1), crowding (0.06 a person over),
  the flames at 41 (+0.15), the village's size against `FEEDS` 34.
- **Newcomers** (`arrive`): when pressure is under 0.15 and danger under 0.4, `NEWCOMER_CHANCE`
  0.05 × (1 − pressure) × (1 − danger) a morning, `COMER_GAP` 6 days apart, from `COMERS` (a widow
  from Brindlecombe with her boy, a carter, a traveller from Saltmere, a cooper, a shepherd, a
  farmhand); a builder only when sent for. They keep threshold night under the chapel roof (LORE
  §5), then live in an empty house (a new flame, while the flames allow) or lodge at the Kettle.
- **Leaving** (`leave`): when pressure is over 0.45 or danger over 0.7, `LEAVE_CHANCE` 0.06 ×
  (1 + pressure) a morning, a grown person the game made goes down to Brightwater (with their
  children if they were the only grown one); else a background son or daughter of the leanest
  house (`leaveKin`); a house desperate five mornings may send one too. Never a canon villager,
  never a child alone.
- **Matches** (`maybeMatch`, `MATCH_GAP` 8 days): two unattached grown people (18–60, within 12
  years, not kin, not the chapel's keeper) who like each other (warmth 25+ both ways) start a step-7
  match (courting, then joining flames; partners can have children).
- **History** (`census`, each morning): day, people, children, babies, background folk, houses,
  flames, houses built, births and deaths; the last 120. **Events**: births, deaths, comings and
  goings (the last 60).

### 52.4 The god sees it (`view10.js`)

- **A person's card** (`personStep9`, above Work): "With child: due in N days (day D)" (and
  "Blessed"), "… is with child by them", "Resting after the birth, until day D" / "Weak after a
  long labour", "Born on day D to A and B. Baby, not a year old." (a foundling: "Taken in on day
  D"), "Hoping for a child", the last thought on a child (who answered), and the building they work
  on (`projectBox`: the stage strip with the current stage's progress, the step, what holds it
  up, materials, builders, the thought and the choice).
- **A house's card** (`houseStep9`): with child there, its project, "Built in your time", burned.
  A house built in this game is a house to click (`isHouse`).
- **A building site**: click it for the project's card (its plan, stages, history).
- **P**: "Hearthvale, as it grows": the counts (people, children, under two, background, households,
  flames of the 41 the Wellstone bears), the size over time (a line of people and one of children),
  with child (and hoping), births, deaths, comings and goings of late, every building project
  (stage strip, held up by), the people by household (names open cards; tags: with child, baby,
  child). ✕ and Esc (before the card) close it; B, E and L close it and it closes them. Rebuilt
  only when something on it changes, never under the mouse.
- The god's acts touch it: blessed fields (food cheaper: room for children, fewer leave),
  a healing touch or a taken offering (a blessing on a couple, a birth, a weak mother), driving off
  a raid (no burning; danger falls), a gift of strength (a builder works half again as fast).

### 52.5 Numbers (`node scripts/r18_step9_sim.mjs 60 3`; the report has the tables)

A quiet god and a god who blesses a lot (fields every third day, a touch on every couple, every
offering taken) both stay between about 19 and 35 people over 60 days; neither dies out nor
explodes (tested). Claude: births ≤ 4 calls a day, building ≤ 4, through the minds' budget (6 a
minute); everything past it is the offline rules.

### 52.6 Saves

`god.serialize()` adds `births` (the pregnancies, the babies and foundlings by id with their birth
day, parents, house and cradle footprint, the couples' last decisions, who rests, the births'
log, calls in flight, foundlings awaited), `building` (every project with its plot by position,
stage, progress, materials, builders and thought; the houses built, burned houses, raised
statues, the ward thinned, thatch used, calls), `growth` (history, events, the newcomers by id,
who is expected). Households save `founded`, `movedFrom`. The calendar saves `born`. On load
(begin): every house this game built is stamped again where it stood (by tile position; idempotent),
sites of the unfinished drawn, statues raised placed, burned houses scorched and their families
lodged; babies, foundlings and newcomers are made again at home (their age from their birth day);
a call in flight is decided offline. A step 1–8 or fix-round save has none: nothing built, no
babies, the history counted from the load, 38 flames.

### 52.7 After the tester (step 9)

- A project's own marked plot is never "taken" by itself (`isFree(…, { skip })`): build farther
  stays on the edge of the vale when there is land there.
- The name chosen at the labour (rules or Claude) is the baby's name.
- A burned roof lodges every flame under it (two flames, one roof: one rebuild); someone already
  bunking elsewhere keeps their bunk; a lodger sleeps where they lodge (`npc.spotFor` skips their
  own bed in the burned house); the rebuild brings them home.
- A mother resting after a birth stays home whatever errand her day had.
- A newcomer lodging at the Kettle is no flame of their own (they count under the Thornbury flame
  while they stay), and leaves the Kettle for an empty house only while a flame is free.
- One who went up to ask for a child leaves the ask when standing by the stones.
- B, E and L close the village view (one panel at a time).
- Background kin are counted as people ("his three younger sisters" is three) and named for the
  one the game shows under the flame ("Wys's younger sister").
- Words: no capital "The" mid-sentence; "by him" / "by her"; "a shed for the Reed house"; no Work
  section on a baby's card; "Starting on the frame up" at 0%; whole numbers for materials; a project
  given up shows only that day.
- In a god game no blow lands on a baby or a child (`combat.canHarm`), from anyone.
- A household that moves says so in its note; the village view is opaque; the chart's legend clear.

## 53. The god game, step 10: the village talking (round 18; the living village, part 4; the author: "I am still unable to see conversations between the villagers. They do not speak in chat or when they get close to each other"; "a villager's day should run by the game's rules, without AI; the AI is the brain, the thinking pattern, when something goes wrong and when they think"; "the AI shouldn't just be used when anything goes wrong, but also for thinking")

Code: `src/god/converse.js` (`god.convo`) with `converse_data.js` (topics, words, outcomes, gatherings,
bends); `src/god/chatter.js` (§51.3) still finds who meets and says every line; the view in
`src/god/view11.js` (mixed into `GodView` after the fix round's log, which it replaces); the npc's
day in `src/entities/npc.js` (stop and face while talking; their own barks wait). Tested in
`tests/r18_god_step10.test.mjs`; numbers by `scripts/r18_step10_sim.mjs`; seen in
`scripts/r18_god_check.mjs --step10`.

### 53.1 Real conversations

- **Who and why.** Chatter's meeting (two who can talk, `MEET` px, same roof, not met in
  `GREET_GAP` hours) greets as before (never the same greeting twice in a row for a pair), then
  asks `convo.begin(a, b, { meet })`. `reasons(a, b)` weighs every reason either has to speak, from
  their lives: `purse` (their house struggling or desperate: the larder, the hearth, the roof, the
  coin), `work` (a step that failed today, step 8), `birth` (a pregnancy or a baby, step 9),
  `building` (a project, its stop), `grief` (a death in three days; mourners most), `danger` (a raid
  on or yesterday, a hunt out, a great one alive), `god` (a believer, a doubter or one unsure:
  `side` for / against / unsure), `godnews` (fresh news of the god's doings they have and the other
  has not), `warning` (step 5's warnings they know), `follower` (a gift or a level), `love` (two
  unattached, close in age, not kin, warm), `quarrel` (a grudge, a rival, an enemy, a debt they are
  owed, a quarrel lately), `secret` (their own, to a confidant), `gossip` (someone else's, by
  `tellChance`: curious, a known talker, low trust in the owner, not kin), `truth` (they were told a
  bent version and meet one who saw it), `news` (the village's gossip), `whisper` (a betrayer's plot
  and a candidate from `rankAllies`), `kids` (their children); for children `play`, `chores`,
  `stories` (the great ones), `godkid` (the god as their parents speak of it), and child-safe news.
  The highest weight wins (with a little chance, less if it was the pair's last topic); below
  `REASON_MIN` they only greet. A pair keeping apart (`avoid`) does not meet.
- **Turns.** Two to six lines (`MAX_LINES`): `open` (the one with the reason), `reply`, `more`,
  `answer`, the close the outcome chose (said by `closeBy`), and a parting word between warm
  friends. Placeholders from the facts (a capital placeholder capitalises). The pair's last
  conversation's lines (`lastLines`, kept for 500 pairs, 300 saved) and the lines already said are
  never picked again: no line twice in a row for a pair.
- **Claude** writes the whole exchange when the topic is weighty (`WEIGHTY`) and the bond close
  (warmth 40 either way, kin, or a whisper), neither is a child, and the day's budget allows
  (`CLAUDE_DAY` 4 for pairs and groups together, one in flight): one call through `ask.js`
  (`kind: 'talk'`) with both people's briefs (their mind and what they remember from talk), the
  stake, and the topic's allowed outcomes as an enum; the answer is `{ lines: [{ who: 'a'|'b', say }],
  outcome }`. `validate` drops an outcome off the list (the rules decide then) and bad lines (the
  rules' words). Marked `by: 'claude'` on every line and in the log. In flight at a save: decided
  ("nothing came of it") on load.
- **One line at a time.** Every line goes through chatter's queue with its conversation id; each
  conversation says its lines `LINE_GAP` apart; on screen, two lines of different conversations are
  `SCREEN_GAP` (1.1 s) apart, and the conversation of the one the god follows goes first. The two
  stand and face each other while they talk (a walk is paused, `npc.routine`), and their own
  passing barks wait (`npc.say`, unless a shout).

### 53.2 Talk changes things

Each topic offers a fixed list (`TOPIC_OUTCOMES`); `allowed` filters it to what is possible now
(`possible`) and, with a child in it, to `CHILD_OUTCOMES`. The rules choose (`decide`, from bonds,
faith, fear and nature) or Claude picks from the list. `apply`:

- **bond:** `warm` (+5 warmth, +2 trust both ways), `cool`, `fond` (+7/+3; at 45 both ways, unattached,
  `crush` tags; step 9's `maybeMatch` reads the warmth), `quarrel` (−9/−6, a `grudge` tag, the day
  kept), `make_up` (+11/+5, the grudge and the keeping-apart gone);
- **rumour:** `news` (the rumor passes face to face: `pass` uses the village's `rumors.hear` and its
  growth, and may bend it once more (`BEND`, 30%, from a straight teller); the chain of who told
  whom is kept, `chains`; the hearer of a bent version remembers who told it, `heard`), `share_why`
  (the hearer learns the cause of a failed step, `economy.mem.known`), `lie_found` (trust in the one
  who bent it −12; remembered as a lie);
- **secret:** `confided` (the hearer keeps it), `secret_told` (the owner's trust in the teller −10:
  word gets back), `secret_kept` (+5);
- **faith:** `faith_up` / `faith_down` (±4), `doubt` (fear +5, faith −1.5), `warning` (step 5's
  `warnings.heard`, its rumor passed, fear +3). Talk moves one person's faith at most `FAITH_TALKS`
  (2) times a day, so steps 2–9's balance holds. News of the god (`godnews`) is always passed, and
  how it lands depends on the news (dark news: valence below 0 or fear 2 or more), the teller's side
  and the hearer's faith, fear and nature;
- **plan** (carried out by the rules, `plans`, saved): `plan_lend` (an hour later the lender's house
  pays up to 8 coin to the borrower's, and a debt thread is made), `plan_food` (3 days of food from
  one larder to the other), `plan_build` (they join the project's builders, for the bond),
  `plan_stones` (both mean to go up to the stones, `households.toTheStones`), `plan_hunt` (they join
  the hunt out, `hunts.join`), `plan_avoid` (they keep apart `AVOID_DAYS`);
- **betrayal:** `won_over` (the plot's allies), `refused` (trust −8), `reported` (trust −15; the plot
  marked `reportedBy`; the hearer goes up to the stones; the god's log and a notice: "Elda refused
  Hess's whisper, and is coming up to tell you: Hess means to break your stones"; the betrayer's
  card says it). A plot asks each person once (`asked`).

### 53.3 Memory

`mem[id]` keeps `MEM_MAX` (6) conversations that mattered (not "none", and not plain warmth unless
weighty): with whom, the topic, the outcome and the gist as the hearer heard it, or a lie. A weighty
gist also goes to `god.remember` ("Hess told me something up there is awake"), so Claude's briefs
read it. When a pair meets again (the next day, or four hours on), the one who heard it may refer
back ("You told me…", "You lied to me…") and the other answers as they think now. `secrets[id]`
keeps `SECRET_MAX` (4): their own (`ownSecret`: fond of someone, a debt, a follower's fear, a warning,
hunger) and others' with who told them (`retell`, said in the third person). All saved; older saves
start empty.

### 53.4 Groups

`GATHER`: the Ember Kettle (17–23), the square (8–17), the Moot on the square (dues day, 10–12), the
chapel (a death in three days), the house of a baby born today, the stones. Every few seconds, at
most once a place in `GROUP_GAP_H` (3) hours, three to five people there (`GROUP_MIN`, `GROUP_MAX`) hold
a group conversation: a `toast` (a birth, a house built, a great one beaten: everyone warms, most to
the one honoured), an `argument` (a believer and a doubter: they cool, the rest lean toward the side
with more there, and fear rises), a `speech` for or against the stones (listeners ±3), a funeral
(grieving together warms), or the evening's talk (news round the table). A faith matter is for grown
people only; children are there for a toast or the talk. One Claude call at most (letters for
speakers). Lines 3–6, one at a time.

### 53.5 The god sees it

It cannot join (it speaks only at the temple and in dreams). **F** follows anyone: their
conversation's lines go first on screen. **L** ("The village talking") shows whole conversations,
grouped, newest last, with their place, topic, every line, who answered (Claude) and the outcome
("Bram told Mira that the shrine is cursed: a doubt was planted in Mira"); filtered by person and by
topic (selects; keys typed there never move the eye); not rebuilt under the mouse; ✕, Esc and L close
it. A person's card: "Lately talked with" (the conversation now, line by line; the last three with
how they changed them; what they remember; the secrets they keep; a plot someone reported). The
god's own acts become talk within hours: a sign, a miracle, an answered offering, a bolt (their
rumors, §44.8), and now a dream told aloud (`god_dream_told`) and an offering the stones took
(`god_offering_kept`); the one who has fresh news of the god seeks someone to tell (a pair may meet
again after `URGENT_GAP` 1 hour instead of six).

### 53.6 Children and babies

Children talk (play, chores, stories, the god as their parents speak of it, child-safe news) and
are talked about (`kids`). A conversation with a child is only ever about `CHILD_TOPICS` and ends in
`CHILD_OUTCOMES` (warm, cool, news, none): no plot or whisper, no plan, no faith, no secret, no
warning, no adults-only or grave news, never Claude; the faith matters of a group leave them out.
Babies and small children never talk (`chatter.can`).

### 53.7 Budget and speed

Claude: 4 conversations a day (pairs and groups), one in flight; everything works offline. Over a
fast 10-day simulation with a stand-in provider: 4 calls a day, never more. Conversations: 40–70 a
day in the simulation (the real game has fewer: people must meet). Frame rate at x4 with the grown
village (28 people): 48–60 fps at 1920x1080 and 60 at 1280x720 in the browser check; the tester saw
dips to 36–41 for some seconds at 1920 (headless software drawing, other browsers running).

### 53.8 Saves

`convo` in the god's save: the last 40 conversations, memory, secrets, bent versions held, plans
(open and two days done), keeping apart, quarrels, the pairs' last lines and topics, the chains of
who told whom, gatherings' times, talk's faith moves today, the day's counts, Claude's count, calls in
flight. Chatter's log keeps 80 lines (160 live) with their conversation ids. A step 1–9 or
fix-round save has none: no conversations remembered, the old talk log shown as small talk.

### 53.9 After the tester (step 10)

- Only the one who heard it refers back ("you told me…"); memory keeps the hearer's words
  (`gistYou`), the log a third-person form (`gist3`).
- A conversation ends unsaid when its two part (farther than three meeting distances, or under
  different roofs) or one sleeps (`chatter.together`); while Claude writes, the two are held by real
  time (at most 45 s), not world time.
- Words are whole exchanges (`ex`: open, reply, more, answer), with variants for one's own news, a
  birth in one's own house, and a pregnancy (never talked of as a birth); placeholders at a
  sentence's start capitalise; ids are never said for names.
- A warning travels only as a warning (never as news; a warning rumor passed teaches it,
  `warnings.heard`); children never hear news of the god.
- Gatherings talk as their place does (the Kettle, the square, the Moot, a birth, the stones, a
  funeral); nobody calls Elda by name; a child is in a gathering only for a toast, a funeral, or the
  square's or a birth's talk; in an argument or a speech each answers by their own side; the gist of
  a speech comes from what happened.
- One person talks of one death at most twice (`GRIEF_TALKS`), and only mourners after the first day.
- A reported plot whispers no more; the first to report it stays named.
- Claude's lines only from the speakers there, placeholders stripped, cut at a word; one line is
  not enough (the rules' words, not marked Claude); a late answer after a load never lowers another
  call's count; the day's count loads bounded.
- Plans never touch a child when carried out; a greeting holds the two a moment and its answer fits
  the hour; L's filters refill when it opens again, Esc in a filter closes it; the one followed stays
  between the talk log and the card (`cam.followShiftCss`).

## 54. Claude on claude.ai: the reply's shape, and offline reasons in plain words (after Version 26; the author, playing on claude.ai: every answer said "Claude didn't accept how the game asked, so the offline mind answered")

On claude.ai the page asks Claude through `sample.json`, which enforces no schema: the prompt must say
what JSON it wants. The god game's prompts (steps 1–10) left the reply's key names to the schema,
which only the key path enforces, so on claude.ai Claude named the keys its own way (`response` for
`say`), the game found no `say`, and marked the answer `invalid_request`. Every shrine talk, dream,
conversation and reaction fell to the offline rules.

- `ClaudeAiProvider.complete({ rules, task, schema })` adds one line after the task when a schema is
  given and the prompt does not already name every required key in quotes (`namesKeys`): "Reply with
  only one JSON object …, matching this JSON Schema (use exactly these key names, and fill every
  required one): {…}" (`schemaLine`). Lyra's prompts, which carry their own JSON example, are unchanged.
- Offline reasons say what really happened (`OFFLINE_WORDS`, `PROBLEMS`):
  - `bad_reply`: Claude answered, but not in the form the game needs (`ask.js` for a reply that is not
    a JSON object; shrine talk, dreams and conversations for a reply missing its lines);
  - `usage_limit`: sample's `rate_limited` with `reason: 'usage_limit'` (the viewer's own claude.ai
    limit, until it resets), not "busy";
  - `no_credit` (a key): also a spend or usage limit the account set (`NO_CREDIT_RE`: "credit
    balance", "usage limits", "regain access", billing);
  - `invalid_request` and `upstream_error`: Claude's own short reason after the words ("(Claude said:
    …)"), scrubbed of any key: the god game's "who answered" mark (`whoAnswered`, the last reason for
    that code this visit) and Lyra's and the villagers' notices (`withReason`).
- Tests: `tests/r18_claudeai_shape.test.mjs` (a stand-in claude.ai that can only use the key names the
  prompt gives: the shrine reply is usable; prompts that name their keys are left alone; each reason).


## 55. The god game, fix round 2: the call to the stones; sizing up a great one (round 18; the author, playing Version 27: "to talk to make them come to my shrine, like as an order. Come to my shrine"; "I give someone 50% lightning … they still did not accept to go to a boss that is level 4 while they are level 5, and I will be healing them"; "they should refuse every raid if they are alone", a complaint)

This section overrides §51.4 where they differ.

### 55.1 The call to the stones (`src/god/calls.js`, `god.calls`)

- **Who.** By the card ("Call to the stones", `view12.js`): anyone grown who carries one of the god's
  gifts (the power links them). In a dream: anyone the god may dream to; the dream's words are read by
  the game's rules (`isCall`: "come to my shrine / the stones / me", "walk up to the old shrine",
  "visit my stones"; never with "don't / stay away"). Claude only words the dream's answer as before.
  Children: no button (`canCall` → `child`), a child's dream does not send them, an old save's call on a
  child is dropped.
- **Weighing** (`weigh`, offline rules, no Claude): `STANCE_WILL` (follower 0.95, believer 0.68,
  curious 0.25, lapsed 0.12, refused 0.08) + (faith − 50)/300 − fear/200, nature (AWE +0.08, FEAR −0.2,
  traits ±0.05–0.07), minus what holds them back (`HOLD`): a raid 0.6, a great one's ground on the road
  to the stones or one roaming near it 0.5 (`greatOnRoad`), a small child of theirs at their side with no
  other grown kin there 0.45, night 0.3 (a card's call only), beasts or raiders near 0.3, wounds (under
  half health) 0.3, work 0.12 (a card's call only). `rand() < score` (0.02..0.98). The biggest hold is
  the reason; with none, fear (fear ≥ 30), else "not today" (follower/believer) or doubt. A doubter
  (or a frightened one) who refuses spreads `god_called`.
- **Asleep:** a card's call is heard as a dream (`answer: 'dream'`) and decided when they wake (the
  night is then no reason).
- **Coming:** `entryFor` (read first in `faith.entryFor`, before sleep and work; Lyra through
  `lyraEntry`): to the shrine (or the god's seat now), `vl:god-called-*`. Arrived (`atShrine`):
  `waiting` for `WAIT_HOURS` 1.5 (faith +2), the card's talk box is there as for anyone at the stones;
  then `done` and back to their day. Not there in `ROAD_HOURS` 6: `missed`. A refused card call cannot be
  repeated for `CALL_AGAIN_HOURS` 2.
- **Shown:** the card line ("Called to the stones: coming / refused (why) / waiting for your words /
  asleep, they hear it as a dream"), a notice and the log; their thought (`kind: 'call'`). Bus
  `god_call { id, how, answer, why }`. Saved: `calls`.

### 55.2 Sizing up a great one (`hunts.odds`, `soloOdds`, `groupOdds`, `godHeal`, `wound`)

Measured with `scripts/r18_fix1_fights.mjs` (extended: `heal`, `might`, `bossHp`; a fight is lost
only when everyone is dead, down with no touch to lift them, or 400 px off its ground):

- **Every gift** (`prowess.strength(e, bossId)`): healing 4 × share, ward 3.5 × share, a body gift
  that does not fight 1.5 × share, a fighting gift 5 × `shareWorth(share)` × `resistOf(boss, power)`.
  `shareWorth`: a weave's blow over its wait against 100%, after a great one's hide (`HIDE` 1 of
  `scaleOf.dmg`): 100% 1, 75% 0.37, 50% 0.13, 25% or less next to nothing (measured: 50% lightning dealt
  about 0.13 of what 100% dealt). The body gift strength counts its share as before. Against a named
  great one, fight experience adds up to 15% (`knows`).
- **The god's healing** (`godHeal`): counted when the god's level has the healing touch (`mend`), the
  lair is within its reach, its might pays at least `HEAL_MIN` 3 touches (5 each), and someone in the
  group trusts it (faith ≥ `TRUST_FAITH` 50, or healed by the god before: `healedBy`, saved). It
  stands in for a healer (no `UNSUPPORTED` cut) and multiplies: `healMul` = 1 + `HEAL_PER` 0.3 ×
  touches ÷ the group's size (measured alone: 8 touches about ×3.4, 20 about ×7).
- **Its wounds** (`wound` = health share): a lone fighter's time to kill scales with it; a group's
  danger is `DANGER` × (0.15 + 0.85 × wound).
- **A lone fighter** (`soloOdds`): time to kill = `KILL_T[boss]` × wound ÷ `punch` (whole fighting
  gifts, each by `shareWorth` and resist, + 0.01 a level); time they last = `ALIVE[boss]` × `hold`
  (1 + 0.5L + 0.01L² + relics + ward 3.5 × share + healing 4 × share; × 0.75 unsupported; × (1 +
  knows)) × `healMul`. Odds = last ÷ kill; a kill beyond `FIGHT_LIMIT` 255 s caps it. `KILL_T`: Varek
  120, Greyjaw 230, the Mother 190, the Lake's Hum 163, the Warden 170, the Stag 160, the Shepherd 228,
  the Thundercrown 158. `ALIVE`: 5.2, 8.3, 3.7, 11.7, 7.4, 11.2, 12.1, 14.7 (the Mother's brood makes her
  the deadliest alone).
- **A group** (`groupOdds`): fix round 1's measured rule, unchanged in scale: Σ strength (without the
  great ones' resist, as `DANGER` was measured) × 0.75 unsupported, or × `healMul` with the god's
  healing; ÷ danger; goes at `ODDS_AT` 0.9.
- Being given power never sends anyone: 50% lightning alone never has the punch to kill a great one at
  full health, healed or not; it may finish a badly wounded one (Varek at 10–15%: measured 2 of 2 at 15%).

### 55.3 Going alone; friends come over

- `decided` (they chose to go): their own odds (`soloOdds`) ≥ `ALONE_AT` 1.5 → they go alone ("Alone,
  but the stones are with me. The stones will close my wounds." / "Alone. I can take it.").
- Else they ask friends (`findCompanion`, the strongest and dearest first, until the party's odds reach
  1.25 of the bar or `GROUP_MAX`); those who say yes go into `hunt.coming` and walk over to the one who
  asked (`entryFor`: `vl:god-hunt-gather-*`); the prepare time stretches to `GATHER_SECONDS` 40. Each who
  arrives (within 72 px), or all still standing when the time is up, joins; then the group is weighed
  (`groupOdds`): too weak, they all stay home ("There are not enough of us…"); else they set out.
- Nobody would come: they stay home at once ("Not alone against that, and nobody would come.").
- `will` counts every gift's share (to one whole power) and the odds against the bar (−0.3..+0.3).

### 55.4 Levels mean the same thing

- `shownLevelOf(boss)`: the least level N at which one person with one whole fighting gift (lightning
  or fire, the better against its hide) and `STD_TOUCHES` 20 healing touches has odds ≥ 1 alone at full
  health. Measured and shown: Varek 5, Greyjaw 4 (fire), the Mother 8 (fire), the Lake's Hum 2, the Bone
  Warden 4, the Hollow Stag 1 (fire), the Iron Shepherd 2, the Thundercrown 2 (fire). The great ones'
  own numbers (health, might) are unchanged; `BOSSES[id].level` stays the stranger's level.
- Shown on the great one's card ("a great one of level N", and what it means) and on "Send against…"
  (`level N · in their favour / even / hard / hopeless`: `oddsWord`, ≥ 1.3, ≥ 1, ≥ 0.6, below), with
  the reason in the title (counting on the healing, not trusting it yet, wounded).

### 55.5 They turn against the god only for a reason (item 5; `src/god/regard.js`, `god.regard`)

The author: "They find it easy really to hate me … Just make them hate me if there's a reason to hate
me, not just because. I should be something they could ask for help and want to help."

- **What turned people before** (each now gated): talk (step 10: `faith_down`, `doubt`, `warning`
  outcomes, the commonest when the god is active; any pair could plant a doubt); dark god-news in the
  gossip (`gossip.js`: fear and −faith for warnings, ominous signs, a bolt seen); the hidden warnings
  (`warnings.js`: believed at fear 40+, feeding plots and the burning); the morning's decision
  (`faith.decide`: a no at faith 40+ became `refused`, a hostile stance, on a roll); unanswered
  prayers (−7, `ignored`) and refused offerings (−6); a betrayer's motive from fear and warnings alone
  (with the fallback reason "something in me will not kneel"); the burning from village belief and
  fear alone; fear from any sign (statues, wind, crows, a bolt) with no cap.
- **Wrongs** (`addWrong`, weights `WRONG_WEIGHT`): a bolt on a person 3 or on a house 2, crows 1, a door
  mark 1.5, a body taken / a failed taking / a body broken 4, someone dead on its errand 2, a gift taken
  back 1 (0.5 in part), harsh words from the stones 0.5. Who knows: the one it was done to, their kin,
  anyone awake within `SEE_R` 170 px; and those a knower tells (`tell`, in a talk that turns against the
  god, or for it). Bus `god_wrong`. **Kindnesses** (`addKind`): a healing touch, blessed fields, the
  well, an answered prayer, a raid driven off (those it saved).
- **The gate** (`faith.add`/`addFear`): a fall in faith for any reason that is not a real wrong
  (`REAL_WHY`: takes, harsh words, a death on its errand, kin taken, raid hurt, possession, betrayal)
  stops at `WARY_FAITH` 30 (or where it was, if lower), half as hard for someone who knows a kindness;
  fear stops at `WARY_FEAR` 25; both unless they know a wrong. A morning's no without a wrong or fear
  is "not yet", not `refused`.
- **Talk** (`converse.allowed`): `faith_down` only when the teller or hearer knows a wrong (the hearer
  then knows it); to someone who knows a kindness and no wrong, `doubt` and `warning` are not taken up
  ("the stones healed my boy"); `faith_up` passes on the good the teller saw.
- **Warnings** (`warnings.believes`): believed only by someone who knows a wrong. **The burning**
  (`uprising.check`): only when at least half of those who believe (and two) know a wrong.
  **Betrayal** (`betrayal.eligible`): a real reason (a wrong known, a grudge) or a strong ambition
  (`ambitious` ≥ 0.6) with the power to try (strength ≥ 0.5); the wrong is their first reason, in words.
- **Asks from trouble** (`trouble`, hourly 7–21, `TROUBLE_A_DAY` 3): a sickness in the house (heal),
  an empty larder (harvest), a raid or a great one within 30 tiles of home (safety): an ask in
  `offerings.asks` (`home: true`), a notice, their thought; answered as any ask (`offerings.grant`: +12
  faith, told about, a kindness they know of).
- **Measured** (`node scripts/r18_fix2_regard_sim.mjs 20 1`, a fast village of 17–19 grown people, one
  warning found on day 4): see reports/r18_fix2.md (kind, idle and cruel gods, days 10 and 20, before
  and after). Saved: `regard` (wrongs, kindnesses, who knows; children dropped).

### 55.6 One follower can raise the stones (item 6; the author: "my people, one person, can't rebuild the shrine")

- `building.morning`: while the god is shrineless, one follower at faith `SHRINE_FAITH` 50 or more is
  enough to propose the shrine project (was: two at 70); kin, friends and believers join by the bond
  (step 9's helpers), slower alone. A project that fails stops them and they think (step 9); while the
  stones are down and anyone loving still follows, a new one is proposed each morning: never given up
  for good. Statues still need two at 70.
- The god may ask (`building.askShrine(e, how)`): "Raise my stones" on a gifted follower's card while
  shrineless, or a dream with "raise / rebuild / restore … stones / shrine / altar". Any follower agrees
  unless their fear is greater than their faith; one already at it keeps at it; never a child.
- Shown: the propose notice, the card's project line and button ("Raising your stones"), the village
  view (P). Measured (`node scripts/r18_fix2_shrine_sim.mjs 3`, one follower, everyone else unaware):
  4 game days unasked (faith 60), 3–4 asked (faith 40); before, never.

## 56. The god game, fix round 3: no child from one person; children drawn as children; the woodcutter cuts trees (round 18; the author, playing Version 29: "There is a guy that literally made a child by himself. No idea how that works. And also, children do not look like children. And also, there's a guy who should cut trees, but he's literally going to the same place each day and just sitting there.")

### 56.1 A child is born only to two people on the map

- **Background spouses brought in** (`src/god/spouses.js`, `bringInSpouses(god)`, called by `god.begin`
  after `economy.ensure`): every background wife or husband of someone the game shows, living in
  Hearthvale, is a real villager (an NPC with name, age, house, work, card, schedule, a bed of her own,
  the `spouse` tag both ways, a household member; her kin line removed and `kinEat` lowered by 0.8 in an
  old save). Today that is Nell Tolley (24, Oswin's wife, LORE §5). Idempotent on new games, old saves
  and loads; a dead Nell's body comes back as anyone's. `SPOUSES` lists them; the Holloways are a
  background flame with nobody shown, so no couple of theirs exists.
- **Couples** (`births.couples`) are only two people the game shows (the `bg:` branch is gone).
  `births.conceive` refuses unless both are `shown` (on the map, alive, not hidden, with a profile).
  The newborn's `parents` are both, and `parentNames` read from the entities.
- **Foundlings** carry `keepers` (who took them in) and `from`; their card reads "A foundling, not
  born here: came up the road from Saltmere with the carter and was taken in by Hess and Sabeth on
  day N." (`takenInWords`); parents' cards say "Took in …", the village view "taken in by …".
- **Newcomers' children** (`growth.originWords`, `growth.cardFor`): "Came up the road from Brindlecombe
  with his mother, Marta Brook (a widow …), on day N. Not born here."
- **Cards and P**: a parent's card names each child and the other parent ("Father of Alric (with
  Nell), born on day 1"); the village view tags each child "born to Nell and Oswin" or "taken in by …",
  and the births of late say the same.
- **Old saves** (`births.repair`, in `afterBegin`): `bg:Nell`'s pregnancy, couple (`oswin+bg` →
  `nell+oswin`), awaiting foundling and log names move to Nell; a baby with one parent gets that
  parent's spouse or partner on the map, or, with nobody, becomes a foundling taken in by the
  household's grown people ("came up the road from Brightwater").

### 56.2 Children drawn by their life stage

- `src/art/body_size.js`: `heightFor(age)` as a share of a grown body's 23 px (baby 0.30–0.34, small
  child 0.40–0.46, child 0.48–0.64, youth 0.78–0.90, grown 1), a little smaller than life so a child
  reads as one from the god's height; `scaleFor(age, build)` divides by the build's own height, so a
  'tiny' baby build is no taller than any other. `bodyOf(game, e)` caches `{ stage, scale, height,
  pace, head, mid }` per day and sprite key on the entity (`e.bodyScale`, `e.sizePace`).
- Drawing: `atlas.draw(…, { scale })` shrinks about the anchor (the feet); `Entity.draw` passes it and
  shrinks the shadow. A baby is never a sprite: `drawBaby` paints a cream swaddle with the family's
  band, lying (cradle, bed, floor) or upright in the arms of a grown person of their own house
  (`carrierOf`: a parent within 30 px first); the carrier draws it at the chest, or over the shoulder
  facing away. `births.carry` moves a held baby with its carrier and lays an unheld one in its cradle.
  A baby sleeps, and is awake 12–13.5 (a feed) and 18.5–20.5 (`newfolk.scheduleFor`).
- Size follows: `sizePace` (a small child 0.7, a child 0.82–1, a baby 0: carried), bubbles and name
  tags (`bubbles.headHeight` → `body_size.headHeight`), the god's hover ring and click
  (`view.pick`/`place` use `midHeight`; the body under the cursor wins), a child in a grown bed lies
  smaller under the blanket (`characters_bed.drawSleeperInBed`).
- **The cradle** is a one-tile `Bed` with `cradle: true` and its own sprite (`prop:cradle`, 14×17, a
  pale blue quilt), placed on one free floor tile; an old save's two-tile cot becomes a cradle on its
  foot tile. Oswin's bed sprite (`prop:bed:guest`) never existed and drew nothing: his bed is the
  `patch` quilt, Nell's `honey`.
- Everyone is sized: Pip, Tansy, babies, foundlings, newcomers' children; the stage follows the
  calendar, so saves keep it.

### 56.3 The woodcutter fells real trees; every worker works

- **Why he sat**: the stand was only a number; every day he walked to one tile at the near coppice
  (`spotOf`) and, with no `workTool`, the NPC's work only "tended" (stood and looked about).
- **The stands are real trees** (`src/god/stands.js`): the trees within `STAND_R` 7 tiles of a place's
  tile; `places[id].n` is how many stand (`economy.syncStand`, each morning and each tree felled). A
  new place, `wild_stand` ("the near wilds past the wood's north edge", tile 61,−4, beyond the bell).
  `TRADES.oswin.stands = ['near_coppice', 'far_coppice', 'wild_stand']`.
- **The day**: `plan` picks the nearest stand with a tree standing and the way open (`standFor`); at
  `work`, `took` is whole trees (`round(take × strength…)`, at most what stands), felled one by one
  over the step's hours (`fellDue`; never while the player watches him still walking to it; the rest
  when the step ends); the entry's spot is beside the target tree, facing it (`workSpot`), and his
  appearance has `workTool: 'axe'`, so he swings. A felled tree goes over and leaves a stump
  (`stands.fell`, no logs on the ground); stumps stand again after `REGROW_DAYS` 4 (`economy.felled`,
  saved by tree id; `restoreFelled` on load). The smith's "fetch it myself" fells one too.
- **Nothing to cut**: the work fails `no_trees` ("no trees left standing at the near coppice (6
  stumps, growing back)"); the mind chooses among the real options (find out why, go farther only if
  a farther stand has a tree, sell something else, wait, ask the god); the card shows the reason.
- **Measured** (`node scripts/r18_fix3_work_sim.mjs 10 1`): every trade works every day of ten (the
  woodcutter fells 3 trees a day, moving between the near and far coppice as they are cut and grow
  back), and a shed proposed on day 1 is built in three days by its builders. Table in
  reports/r18_fix3.md.

### 56.4 After the tester

- **Kit Tolley** (4, Nell and Oswin's boy, a background kin line until now) walks the map too
  (`spouses.KIN_CHILDREN`, `bringInChild`: an NPC from `newfolk.makeProfile`, his age kept by
  `calendar.born` from day 1, refreshed each morning by `refreshKin`; the `child`/`parent` tags; the
  household's member, his kin line gone, `kinEat` −0.5). A minor by age, like Pip.
- **A day done or stopped sends a worker home** (`economy.entryFor`): the old fixed schedule's "work"
  never runs after the chain has ended (Oswin swung at nothing on the path when every stand was cut
  out). The card names every stand when all are out (`noTreesWords`).
- **No tree falls without him**: while a raid, a call for help or an errand overrides his work entry,
  `fellDue` fells nothing; at the step's end what he did not cut is not carried (`cutShort`).
- **The work is seen**: an economy work entry carries `busy` (gather, make, serve: the NPC works with
  its hands even with no tool drawn) or `roam` (the watch, the Reeve, the chapel, the shop: it walks
  the round, `npc.performWork`).
- A baby grown out of babyhood is never still held or laid in the cradle (`births.carry`); a seated
  parent holds a baby in the lap; a cradle only for a baby (an older foundling sleeps like a child),
  on a tile with nothing standing above it when the house has one; a baby awake with nobody home is
  "awake in the cradle"; a foundling takes the name of the flame they come under; old-save repair
  never makes two people of one sex birth parents (a foundling taken in by both).

## 57. The god game, fix round 4: take back at the stones; warnings rare and only seekers look; Lyra never the stranger's; the god's servant (round 18; the author, playing Version 30: "I am unable to take people's power when they are near the shrine because the take options disappear. Still hating me is very easy: remove the thing in the map that would make them hate me and make them very rare … make it so there are people who try to find out if you are bad or not. Lyra still talks about me. I want someone I can give orders to: to kill, to do stuff, who does as I say and tells people stuff just so I would like him.")

### 57.1 Every gift control at the stones

The card of someone at the stones took the class `talking`, and `god.css` hid `.god-take` under it
(fix round 2 kept the card to the name, faith and the words for 720 lines). The rule now hides only
the facts and the thought: Take back (every share and All), Take back <other gift>, Add another gift,
Make them stronger and the share buttons are on the card wherever the person is. A test reads the CSS
(no `.talking` rule may hide a gift control) and the browser check takes back a gift from Rowan
standing at the stones, at 1920x1080 and 1280x720.

### 57.2 Warnings rare; only seekers look for them

- **Three in the world** (`warnings.HIDDEN`): the priest's notes under the chapel floor, the marked
  bones off the Crown path, the waystone past the Bone Warden. The other four (the carving, the grave
  of the taken, Wenna's verse, Pip's drawing) are old tales (`old: true`): never placed, never found
  (`atStones` and `remember` say no; no funeral finds a grave); kept so a save that knows one reads.
- **Ordinary people never go looking**: `planDay` plans only the seekers' searches (no errand for the
  curious, the watch after a raid, Lyra). A passer-by stumbles on one at `STUMBLE_RATE` (0.0001 a
  second x (0.5 + curious): about one day in a hundred spent beside it); a hunter at the Bone
  Warden's edge reads the waystone at `HUNT_FIND` (4%), a seeker always.
- **Seekers** (`seekers.js`, `god.seekers`): one to three grown people, by nature: Aveline (the
  chapel keeper), Petra (a doubter who has sat with the dying), Rowan (lost two men this spring); if
  none is in the village, the most curious doubter. Chosen once (a save keeps them). On most days
  (`SEARCH_A_DAY` 0.6) a seeker still looking searches the next of the three places (`SEARCH_WHY`);
  a search finds it at `SEARCH_FIND` (0.5), else "found nothing" (`missed`), two empty searches of a
  place and they try another. Their card: "Trying to find out what the stones are", why, and what
  they did last; the HUD's "Looking into you" lists them (`view13.js`).
- **Weighing** (`verdictFor`, daily and on a find): a wrong known (regard.js) and a warning found, or
  wrongs of weight 3 alone: `bad` (fear +12, faith −10; they tell those close); two kindnesses known
  and no wrong (or one, to someone who trusts it): `good` (faith +10, fear −10; they stop looking);
  a warning alone: `wary` (they keep watching). A made-up mind stays made up, unless a god that won
  them over does wrong.
- **Told only to those close**: a find is no village news any more (no `god_warn_*` rumour); the
  finder tells their confidants by meeting (as before); step 10's `warning` topic is raised only by
  someone who found it, and only to a confidant (hearsay is not passed on again).
- Fix round 2's rules stand: a warning alone never takes faith below 30 nor fear above 25.
  `scripts/r18_fix4_regard_sim.mjs` measures it (the report's table).

### 57.3 Lyra never speaks as the stranger's companion in the god game

`stranger_only.js` (`godNoStranger`: a god game, the god not in a body) gates everything of Lyra's:
`behavior.say` (her bubbles and barks), `mind.addThought`, `mind.addDiary` and the brain's and
autonomy's diary pushes (a sentence about the stranger is cut), `memory.add` (her mind's `filter`),
`chat.addMessage`, the epitaph (`lyraLastEntry` writes nothing), and every prompt of hers: her own
brain's calls (`lyraComplete`: chat, reflection, conversations, the parting) and the god's calls that
speak for her (`askClaude` when a prompt names Lyra) are scrubbed sentence by sentence
(`scrubPrompt`/`scrubText`: the stranger words, the stranger's name, and in her own prompts "player")
and carry a note on the world she lives in (`lyraGodNote`: nobody travels with her; she knows the god
only as the voice at the stones, and only if she has met it); a reply that carries one is not used
(her offline words answer). At the god's begin, her soul's stranger memories, diary lines and
thoughts are let go (`scrubLyra`); her own composed diary says "I" where it said "we" and leaves the
stranger out. The words: `STRANGER_CORE` (stranger, little lamp, long sleep, keeper of the song,
the Wayhouse, carried down, off the Hollowcrown, in their sleep, the hearthwatch stipend, the
traveler) and the player's name. The stranger's game keeps every line.

### 57.4 The god's servant

`servant.js`, `god.servant`; the card in `view13.js`.

- **Choosing**: `canMake` — a grown person (never a child), not Lyra (she lives for herself), a
  follower with faith `SERVANT_FAITH` (70) or more, not turned, not plotting, not while the god wears
  a body, one at a time. `make`: they accept gladly (a line, a thought, faith at least 90; bound,
  their faith never falls below 80); `release` frees them; a body taken releases them.
- **Orders** (`command(kind, target, how)`, `ORDER_KINDS`): `kill` and `bring` need a grown person
  (never a child, never the servant), `preach` none. Refused while held by the watch, down, on a hunt.
  A new order replaces the one in hand. Each order's steps (`order.log`, `order.now`) are on the card
  and in notices; done orders in `orders`.
- **Words, anywhere** (`say`): the rules (`parseOrder`: kill words, bring words, preach words, praise
  words; the person named by `findPerson`) read them into the same orders as the buttons; "who?" when
  no one is named; a child named: refused. Only when the rules find nothing and Claude is reachable,
  Claude picks from the orders offered (schema: `order` enum none|kill|preach|bring, `target` enum of
  grown ids, `say`, `eager`); the game validates it. Claude words the reply to an order the rules
  read (schema `{ say, eager }`); its eagerness moves `eager`.
- **Wanting to please**: `eager` 0..100 on the card; praise (the button, or words like "well done")
  +12; a deed done and a day without a word −10 ("The voice has said nothing since. Did I fail it?").
- **Kill**: they walk to the target (`entryFor`, a `god-` road that follows them) and fall on them.
  The victim flees for the watch if weaker (strength x1.25 below the servant's), afraid or hurt, else
  fights back; they cry out (heard to `HEAR_REACH`); the watch, kin and the bold within 70 px join.
  The servant runs (`RUN_MUL` 1.25); a victim who runs tires after `WINDED_AFTER` s (`WINDED` 0.6).
  Harm each second by strength (prowess.strength). The killing blow is `murder.kill(victim, servant,
  { cause: 'servant' })`; `murder.onKill` (new) lets the servant's rules own what follows (no
  `seenMurder`, no wanted stranger, no posse after the player; `raiseAlarm` refuses an owned record).
  Beaten off below 25% health: an attack, known to the victim and the helpers.
- **The village answers** (`deeds`): witnesses (the murder system's sight rules) cry murder and run
  for the watch; a seen killing is found at once (`murder.found(…, { witnessed })`, owned by
  `onFound`: grief and the funeral are the murder system's). Those who know tell whoever they pass
  (`TELL_REACH`). When one of the watch knows: the bell, and a posse (the watch, the victim's grown
  kin, then the bold) hunts the servant. A body found with no witness: after an hour the watch asks
  who was seen with them (those who saw the servant beside the victim at the first blow); none: the
  case goes cold. Met by the posse, the servant yields to a posse too strong, else fights; beaten:
  held in the guardhouse; would not be taken (health under 12%): killed (`cause: 'justice'`, owned).
  The Moot tries them at ten (at least three hours on): clear witnesses 1, a glimpse, one seen with
  them or one who heard the cry ½ (at most two), a confession 1; 1 or more: a killing hangs them
  (`cause: 'hanged'`), an attack is let go with a warning; less: freed.
- **Blame on the god** (`blame`): only those who know the deed and know whose servant did it
  (`knownAs`: everyone they preached to and whoever stood near, everyone at a trial where the
  servant, known to serve it, says so) learn a wrong `servant_kill` (weight 3; an attack 1.5).
- **Spread my word**: `PREACH_TO` (5) grown people, nearest first; step 10's conversation with the
  new topic `praise` (outcomes `faith_up`, `praise_lie`, `none`; `preachFacts` gives what they tell:
  a kindness the servant knows of, or that it watches over them). The hearer weighs it by their
  nature (devout, curious), the good they have seen, their faith and trust in the servant, less if
  proud; one who knows a wrong takes the servant for a liar (`praise_lie`: trust −15). Faith up: the
  talk's step and 2 + devout x 4 + kindnesses known (to 3).
- **Bring**: they walk to the person and ask; the person weighs it as fix round 2's call
  (`calls.call(e, 'servant')`: no gift needed; the night and work hold as a card's; +0.12 and their
  trust in the servant); agreed, they walk up together (calls' road) and wait at the stones for the
  god's words (`WAIT_HOURS`).
- **Never**: a servant never betrays (`betrayal.eligible`, `rankAllies`, `turn`; never won over by a
  whisper); never a child servant, target or sent; never Lyra.
- **Saves**: `servant` in the god's save (the servant, eager, the order in hand, the last orders, the
  chat, who knows them, the deeds, held); a fight in hand starts again where they meet; a save that
  names a child is not believed.

### 57.5 Smaller

- "Asked of you" drops the ask of someone who has died (`offerings.open`).
- `murder.isPerson`: in the god's game anyone who lives in the vale is a person (as `die` had it), so
  the woodcutter, Nell and newcomers can be killed by the murder system's rules (never a child).

### 57.6 Gemma through Google AI Studio as the minds' first choice (item 5)

The author, during the round: *"I want you to use Gemma 4 26B A4B and Gemma 4 35B instead of your
API."* Asked how: through Google AI Studio with their own key; the fast model for everyday talk and
quick choices, the bigger one for the big moments; if Gemma does not answer, Claude (claude.ai or a
Claude key), then the offline rules.

- **The provider** (`GemmaProvider`, `providers.js`): `POST {GOOGLE_API}/models/{model}:generateContent`
  with the key in the `x-goog-api-key` header (never the URL). No system instruction: the rules go
  first in the one user turn, then the task, then the reply's shape (`schemaLine`, always for this
  provider). It asks for JSON mode (`responseMimeType`); a 400 (a model that refuses an option) is
  asked once more, plainly. The reply is read tolerantly (`JSON.parse`, else `extractJson`). Errors:
  a bad key is `auth` (that key is not tried again until it changes), 403 `auth`/`model_denied`,
  404 `model_denied`, 429 or "quota"/RESOURCE_EXHAUSTED `rate_limited`, other 400 `invalid_request`,
  5xx `upstream_error`. Limits: 45 s for the fast model, 90 s for the deep one.
- **Two models by tier**: `quick` goes to the fast model (`settings.gemmaFast`), `default` and
  `complex` to the deep one (`settings.gemmaDeep`). The player's boxes win; empty, the key's model
  list (`GET /models`) is searched for the family's word: the mixture-of-experts model (an "a…b"
  active size in its name) for fast, the largest for deep (`pickGemma`, `sizeOf`). No model id is
  written into the code.
- **Tiers at the call sites**: deep (`default`): shrine talk (`talk.js`), dreams, the raid chat, a
  person's decisions (`hunts.askChoice` by default: going after a great one, fleeing a fight, a
  betrayal, striking or rousing, a chase, the burning, a child), a betrayer choosing allies, taking
  a body (the ending's lines), jurors, Lyra's nightly reflection. Quick: every passing thought
  (`minds.think`), gift reactions, greetings and chatter, the village's conversations, villagers'
  talk and listening (`village.js`), the village-life reasoner, the economy's and threads' small
  choices, a builder's next step and a baby's name (`askChoice` with `tier: 'quick'`), the servant's
  replies, Lyra's chat (her `modelTier` setting) and her talk with villagers. Calls racing a fixed
  limit wait `DEEP_LIMIT_MS` (60 s) for a deep call, `REACT_LIMIT_MS` (20 s) for a quick one.
- **The order** (`chooseProvider`, `ProviderSet`): Automatic (and the new choice "Gemma via Google AI
  Studio") puts Gemma first when a Google key is saved and the page is not on claude.ai (a claude.ai
  page reaches no other host: `google_in_host`). `ProviderSet.current()` is then a `ChainProvider`:
  Gemma; if it fails (anything but a cancel), the same call to `claudeFallback()` (claude.ai when on
  it, else a Claude key); if that fails too, or there is none, the caller's offline rules. Per-day
  and per-minute budgets are counted at the call sites, so they hold across providers.
- **Who answered**: a reply carries out of sight who gave it (`tagVia`/`viaOf`: `gemma`, `claude.ai`,
  `api`, and why Gemma fell); `askClaude` returns `via` and `fell`; the cards' thoughts, shrine talk,
  the raid chat and the talk log say "Gemma answered", "Gemma did not answer (quota), so Claude
  answered", or, with no Claude, "Gemma did not answer (quota), and no Claude was reachable, so the
  offline mind answered" (`why: 'gemma:<code>'`, `offlineWords`). The talk log marks "· Gemma".
- **Settings → Minds** ("Your own keys (Gemma, Claude)"): a Google AI Studio block: the key (stored
  in this browser only under its own storage key, never a setting, never in a save, never shown),
  "Fast model (everyday talk)" and "Deep model (big moments)", **Find models** (lists the key's
  models and fills only empty boxes), **Test key**, and the words: where to get a key, and that it
  works when playing from the player's own computer (update.bat, play.bat), not on the claude.ai link.
- **Keys scrubbed**: `scrubKeys` (sk-ant-… and AIza…) in every error reason, Test key's words, the
  brain's and the god's call reasons; `saveReplacer` drops `googleKey` and scrubs either key's shape
  from any string in a save.
- §41.7's order (claude.ai, then a key, then offline) still holds with no Google key.

## 58. Google AI Studio: five tries, models in turn, the weakest last, and the tries in sight (after Version 31; the author, playing from their computer: "I want to see exactly what choice I have set in the settings, and then if I sent a message and it does not get accepted by the server immediately, you have to try it 1, 2, and 3 times, okay, or 5 times before you respond to me. It does not work, and worked once and then stopped. But after that, I retested the key, and it restarted working. You should also be rotating models. If the two first attempts did not work with the same model, change it to another model, and then go to the weakest, which is Gemini 3.5 Flash-Lite")

Changes §57.6; everything there not named here holds.

- **What the player waits for** (`persist`): the god game's words at the stones (`shrine`), dreams
  (`dream`), orders to the servant (`servant`), the raid chat (`raid_chat`) (`PLAYER_KINDS` in
  `src/god/ask.js`), and in the stranger's game Lyra's chat reply and villagers' `say`, `aloud` and
  the tempter's talk. Google is tried up to **five times** (`GOOGLE_TRIES`): the tier's model twice,
  the other tier's model twice, the weakest model once (`triesFrom`), filled to five with the last
  model there is. Before a second try on the same model a short pause (a quota answer: Google's own
  "retry in", from 2 to 8 s; else 1.5 s, then 3 s), within the call's budget (75 s quick, 150 s
  deep; one try at most 30 s quick, 50 s deep). A model Google says is not open to the key is not
  asked again in that call. Only after the five tries: Claude (claude.ai, or a Claude key), then the
  offline rules.
- **The weakest model**: a third box, "Last try (weakest model)" (`settings.gemmaLast`); empty, the
  key's list is searched for a "flash-lite" model, the newest version, a stable one before a preview
  (`pickLite`). No model id is written into the code. **Find models** fills it with the others.
- **Thoughts nobody asked for** (every other call): two different models at most, no waiting, a model
  resting after a quota answer (Google's "retry in", 5 to 60 s) skipped, and at most two at once
  (`GOOGLE_BACKGROUND_AT_ONCE`); a third waits for nobody (`queue_overflow`: the offline mind
  answers it, not Claude), so the player's words find the quota free.
- **Never switched off by one refusal** (the "worked once, then stopped until Test key" bug): only
  Google's "API key not valid" keeps the key off (`definitive`; Save key or Test key clears it). A
  403, a 404, a quota or a server error is tried again on the next call.
- **JSON mode remembered**: a model that refused JSON mode once is asked plainly from then on (one
  request a try, not two, which also halves its share of the quota).
- **The tries in sight**:
  - Settings → Minds shows the order of the tries as the game will make them, numbered, for the big
    moments, for the servant's orders and for thoughts nobody asked for, and what comes after
    (`.gemma-plan`); Test key names the model that answered.
  - At the stones, under the words, while the player waits: "Asking gemma-… · try 2 of 5 (the last
    one: quota)…" (`.god-mind-try`, from the `mind_try` event and `god.mindTry`).
  - From the second try on, for every call the player waits for, a notice: "Google did not take it
    (quota). Try 2 of 5: <model>."
  - The answer's mark names the model and the try: "Gemma answered (gemma-…, try 3 of 5)", "Gemini
    answered (…flash-lite, try 5 of 5)"; failing all: "Offline rules · Gemma did not answer (…) …
    Tried 5 times (the models); Google said: "…"".

## 59. The god game, fix round 5: a mind that knows what is going on, a village that finishes what it starts (after Version 32; the author: "stupid text with no knowledge of the character … I told someone to kill someone and he is just going on side quest … they do not try to kill all the raid … I have never seen any villager build a house")

Measured in the built game at Version 32 before a line was changed; the numbers are in the commit.

**§59.1 Errands, and days of their own.**
- An urgent errand (`urgent.js`: a hunt, the god's word, a raid, a call, `god-spread`) is not held up:
  nobody stops such a walker to talk, and `npc.chaseStep` follows the person, not where they were.
- Any other walk is held by a conversation for at most `ROAD_TALK` 2.5 s.
- The walk-planning allowance is per world step (`npc_walker.takePathBudget`), so x4 does not starve it.
- In a god game nobody alive, in the vale and on their feet is "missing" (`village_life.awayOnPurpose`):
  no search, no worry, no "asking after"; an errand to someone who is out is skipped. The dead, the
  fallen and the taken away are missed as before.
- The hunter against any beast (not a great one): `HUNTER_EDGE` deals x2, takes x0.4. Wolves used to
  put Hess in the sickbed every morning.

**§59.2 Raids are fought to the end.** The watch, the hunter and the village's defenders meet a raid
beside the gifted (`isDefender`); a gift makes them brave (`standWill`). They hold the square together
until the raid is within `MEET` 190 px of it (`met()`), then every one goes for the nearest raider,
wherever it is, until none stands. The gifted hit raiders harder and are hurt less (`RAID_EDGE`). The
notice of a night pack says what came (`PACK_WORDS`).

**§59.3 The great ones' ground.** `great.groundAt / holds / avoidFor`: the path planner goes round it,
no day's work, errand (`village_life.heldGround`) or search leads onto it. Only a hunt does.

**§59.4 Calls.** Whoever comes waits `WAIT_HOURS` 1 for a word; after a talk they leave in
`LEAVE_AFTER` 30 s, or at once on `LEAVE_WORDS` ("you may go"), and are not called back by habit for
`FREE_HOURS` 4.

**§59.5 What a gift is worth.** `shareWorth`: 10% 0.06, 25% 0.24, 50% 0.47, 75% 0.71, 100% 1.
`COMPANY` (great.js) carries the god's power in the group into the fight for and against a great one;
`takeMin` 0.09. A healer in the group counts as `MENDED` 1.3. The odds on the card come from the same
numbers as the fight.

**§59.6 The village builds.** Every `HOUSE_EVERY` 3 days, up to `HOUSE_MAX` 6, one at a time, the Moot
raises a house (`building.villageBuilds`), first on the first working morning; or when the god asks at
the stones (`asked`). Ordinary hands build it. While the quarry is held it is timber, with no stone.

**§59.7 One brief for every mind** (`brief.js`): who they are, needs, wants, family (`whoIs`); where
they stand and the hour (`whereIs`); what the voice is, what it gave them, how they stand to it
(`theVoice`); what was said between them (`saidSoFar`). Every prompt in which a person speaks to or
about the god starts from it. In a raid, also what was said in this fight and how many still stand.

**§59.8 Orders at the stones** (`talk.orderIn`): "tell people about me" (`Spread`, `spread.js`: three
people, then a report) and "build a house / statue / shrine". An order is told apart from a question
or a "don't"; "can you …?" is an order politely put. They answer yes or no first, then go, then
report. Someone who does not believe enough, a child, and Lyra for spreading, say no and why.

**§59.9 The screen.** Nothing of the AI's plumbing shows in play (this replaces §58's "tries in
sight": the tries stay in Settings, Minds only). Each try for the player's own words is two calls at
once (`GOOGLE_AT_ONCE`), the first good answer wins. The card is about one person; long parts are
folds. The Interface size setting scales the god's screens (`--uiz`). Everyday kindnesses and small
debts (`SMALL_NEWS`) go to the house's record, not to the screen.

**§59.10 The old sheet.** A seeker's search turns it up 12 times in 100 (`SEARCH_FIND`; at 50 both
seekers had it by the third day). It is one sheet: whoever comes to it second "was shown" it.

## 60. A full vessel you can really enter (after Version 33; the author: "I got someone to 100% of the vessel capacity, and when I tried to get inside of him, I couldn't")

A vessel at 100% says the *body* can hold the god. The *person* must still let it in (§48: full belief,
no fear, no doubt from a warning, no plan against the god, nothing that wards them). That rule stays.
What was wrong: the card said "no risk" and hid the reason; two of the blocks could never be mended.

- **The card answers first** (`view6.personStep6`): "He will let you in." or "He would throw you out.",
  then each thing in the way with what mends it (`MEND`), in words, never a number. At a full vessel it
  is open and stands above the buttons. The line under your power says "ready for you" or "not ready: see
  their card". A try that is sure to fail asks twice. A button that cannot be used says why in sight.
- **Full belief plans nothing** (`possession.wholly`: follower, faith 90 or more, fear under 10, never
  cast the god out): such a person never plots (`betrayal.eligible`) and drops a plan already made.
- **Staying counts**: someone who chose "stay" is not asked to betray again for `STAY_DAYS` 5, unless their
  reason grew. Asked every morning, a strong and ambitious follower said yes sooner or later.
- **A charm comes off**: "Take off your charm" at the stones (`talk.orderIn` kind `bare`, `possession.bare`):
  a follower who is not afraid takes off a sewn-in charm for good, or Aveline's blessing for `BLESS_DAYS` 3.
  A betrayer's iron and salt stays on.
- Saves keep `possession.bared`; an older save starts with none.
