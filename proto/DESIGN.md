# Thornwood Edge: DESIGN (the contract between modules)

Thornwood Edge is a short 2.5D test game inside the Hearthlight repository: Hearthlight's flat
pixel characters as billboards in a low-poly three.js world, a goblin that learns how you fight,
people who choose for themselves, three ways to grow, and the Ledger, a secret system only the
player has. Computer only (keyboard and mouse, 1280x720 to 1920x1080). One chapter, 10 to 20
minutes. This file is the contract four builders code against at the same time; keep it current
when a seam changes. Later ideas (dark deals, serving someone, the binding vow) are in
`proto/NOTES.md` and are NOT built now.

Run it: `npm run build:proto`, then `play-thornwood.bat` (Windows) or
`node scripts/serve.mjs 41764 --open --page=dist/proto/`. Source page while building:
`npm run dev`, then `http://127.0.0.1:5173/proto/` (ES modules, three.js through an import
map). Address options: `?skipintro`, `?seed=N`, `?debug` (the F3 overlay on), `?chat=offline|standin`,
`?quality=low`.

## 1. The loop

`core/loop.js`: fixed steps of 1/60 s of game time, at most 5 per frame (a longer stall drops the
backlog), one render per animation frame with `alpha` (0..1) to interpolate. `loop.timeScale`
slows time (hit-stop, slow motion). Pausing holds a set of reasons (`game.pause('x')` /
`game.resume('x')`); the game is paused while any reason is held. While paused, `update` does not
run and `render` does (panels and the camera stay alive), and game time stops.

One fixed step, in this order (`main.js`):

1. `controlPlayer` (BASE): WASD → `player.intent.move` (camera-relative), the pointer →
   `game.aim` and `player.intent.face`.
2. `world.update` (WORLD).
3. Every system in `SYSTEMS` order: `ai` → `combat` → `people` → `story` → `growth` → `ledger` →
   `sound` (it only listens and plays, §18).
4. `game.interact.resolve(player)` (BASE): the one thing E would use; the hint; E runs it.
5. `entities.integrate` (BASE): movement, separation, world collision, ground height, anim clocks.
6. `rig.update` (camera), `hud.update` (pop-up lifetimes), `input.endStep()` (key edges cleared).

One frame: `rig.apply(alpha)`, `world.render`, `view.render` (billboards), each system's `render`,
the WebGL draw, `hud.render` (pop-ups follow the world), the F3 overlay.

Frame cost: `loop.stats` = `{ fps, frameMs, cpuMs, cpuMaxMs, updateMs, renderMs, frames, steps,
errors }` over the last 120 frames. `cpuMs` is the game's own JavaScript per frame (the GPU
excluded): it tells whether the game is cheap enough for 60 fps even where headless software
rendering shows a low fps. F3 shows it with draw calls and triangles. Budget: `cpuMs` under 8 ms
at 1920x1080 with the full chapter on screen.

A system's `update`, `render`, `install` or `dispose` that throws is caught, logged and listed in
`game.errors` (the F3 overlay shows the last one); the others keep running.

## 2. The game object, sessions, entities

### 2.1 Units, angles, randomness

Metres, y up, the ground is the x–z plane. An angle on the ground (`facing`, a camera's `yaw`) is
in radians with direction `(sin a, cos a)` in (x, z): 0 looks toward +z (north, into the forest),
PI/2 toward +x. `core/math.js`: `facingOf(dx, dz)`, `dirOf(a)`, `angleDiff`, `turnToward`, `damp`,
`cameraRelative`. A camera looking along +z has +x on its LEFT.

Never `Math.random()` in combat, AI, loot or picks: use `game.rng` (seeded per session from
`game.seed`, `?seed=N`) or `createRng(seed)` / `rng.fork('name')` (`core/rng.js`), so a fight
replays exactly in tests.

### 2.2 The game object

`window.__thornwood` in the page (checks read it). Lives for the page:
`version, options, seed, bus, store, mods, rig (camera), three { THREE, renderer, scene, camera,
canvas }, renderer, loop, input, hud, interact, debug { snapshot(), text() }, errors[]`,
`pause(reason)`, `resume(reason)`, `cutin(opts)`, `restart()`, `openPause()`, `time`, `paused`.

Per session (made by `startSession`, torn down by `endSession`; "Play again" = `game.restart()`):
`session` (1, 2, …), `rng`, `world`, `entities`, `player`, `view`, `systems[]`, and each system
as `game.ai`, `game.combat`, `game.people`, `game.story`, `game.growth`, `game.ledger`.
A restart closes every panel (onClose reason `'reset'`), disposes systems in reverse order, clears
entities, the world, `game.mods` and EVERY bus listener, then installs everything fresh. Only
`game.store` carries over (§12). Never keep references to session things across a restart.

### 2.3 Entities (`core/entities.js`)

`game.entities.add(spec)` → entity; `get(id)`, `all()`, `ofKind(kind)`, `near(pos, r, filter)`,
`remove(e)` (gone after the step; emits `entity:remove`), `count()`. Fields every builder may
rely on (set by `makeEntity`):

| field | meaning | written by |
|---|---|---|
| `id`, `kind`, `name`, `team`, `tags` (Set) | kind: `player` `foe` `person` `ally` `pickup` `prop`; team: `player` `wild` `village` `outlaw` | spawner |
| `pos {x,y,z}`, `prev`, `vel {x,z}`, `facing`, `prevFacing` | where it is; `prev*` for render interpolation | BASE integrate (and FIGHT for knock-backs via `busy.vel`) |
| `radius`, `solid`, `speed`, `turnRate` | body; walk speed m/s (`mods 'moveSpeed'` multiplies it) | spawner |
| `intent { move {x,z} (-1..1), face (angle or null), run }` | what it wants this step | player controller (player), brains (AI), PEOPLE (people, allies) |
| `busy { kind, until, lockMove, lockFace, vel {x,z} }` | an action owns the body: roll, lunge, attack, stagger | FIGHT (cleared by integrate at `until`) |
| `moveScale` | this step only (guarding slows); reset to 1 after integrate | FIGHT |
| `look`, `anim`, `animT`, `animSpeed`, `animHold`, `fx`, `visible` | what the billboard shows (§5) | owner; `playAnim(e, name, { time, duration, speed })` holds a one-shot |
| `hp`, `hpMax`, `stamina`, `staminaMax`, `alive` | life | FIGHT only writes (others read) |
| `brain` | AI hook (§7.3) | FIGHT |
| `data.<owner>` | per-builder state: `data.fight`, `data.ai`, `data.growth`, `data.ledger`, `data.people`, `data.story`, `data.world` | each owner, its own bag only |

New per-builder state goes in `e.data.<owner>`, never in new top-level fields. Hidden things (a
person's intent, ceilings) never go on the entity at all (§13).

Anim: when no one-shot holds (`time >= animHold`), integrate sets `walk` when moving, `idle` when
still, `down` when not alive. Hearthlight's anims: `idle walk attack cast hurt down work sit`
(humanoids), creatures have a subset (`render/sheets.js` falls back: attack→idle, hurt→idle,
down→hurt…).

### 2.4 Systems

Each builder's module exports `install(game)` and returns its system: `{ name, update?(dt, t),
render?(alpha, realDt), dispose?(), …its API }`. `main.js` installs `world` first, then `SYSTEMS`
(§1 order) and puts each at `game.<name>`. BASE ships a working PLACEHOLDER in every builder's
`index.js` with the final API shape and `placeholder: true`; the owner replaces the body of its
own `index.js` (keeping the API) and adds files beside it. Any system may call another's API at
any time after install: call through `game.<name>` (never cache across a restart), and expect a
placeholder's API to answer with inert values (`[]`, `null`, `0`).

### 2.5 Who owns which files

| builder | owns |
|---|---|
| BASE | `proto/index.html`, `proto/src/main.js`, `proto/src/core/**`, `proto/src/entities/**` (player controller, placeholder looks), `proto/src/render/renderer.js`, `render/billboard.js` + `render/sheets.js` (internals: ask BASE), `render/actors_view.js`, `proto/src/ui/hud.js` (the shell), `proto/styles/base.css`, `proto/styles/hud.css`, this file's §1–§5, §11, §12, §14, §15, `scripts/build_proto.mjs`, `scripts/proto_check.mjs`, `tests/proto_base.test.mjs`, `play-thornwood.bat` |
| WORLD | `proto/src/world/**`, `proto/src/render/**` except the BASE files above (shaders, instancing, effects, sky), the camera's FEEL (`render/camera.js`: the numbers in `CAMERA`, base yaw per place, cut-in framing; keep `clampPose` and the API), `proto/styles/world.css`, §6 |
| FIGHT | `proto/src/combat/**`, `proto/src/ai/**` (the opponent model, the goblin's brain, the warm-up foes, the goblin's memory), the HUD's fight parts (slots `fight`, `foe`, the THREAT banner through `hud.banner`), `proto/styles/fight.css`, §7, §8 |
| GROWTH | `proto/src/growth/**`, `proto/src/ledger/**`, the level-up, character (C), inventory (I) and Ledger (L) panels, slots `corner` and `ledger`, `proto/styles/growth.css`, `proto/styles/ledger.css`, §9, §10 |
| SOUND | `proto/src/audio/**` (the engine, the effects, the music, the ambience, the system that hears the bus), `proto/src/ui/settings.js` (the Settings screen), `proto/styles/settings.css`, §18 |
| PEOPLE | `proto/src/people/**`, `proto/src/story/**`, the chat and the person card (slots `person`, `chat`, `quest`), the title, how-to, hook and end cards, `proto/styles/people.css`, §13, `proto/README.md`'s story lines |

Shared: `main.js` (the `SYSTEMS` HOOK POINT), `core/events.js` (`EVENTS`: add your event names
there, in your block), `core/mods.js` (`STATS`, `FLAGS`: add your names in your block), this file
(edit your own sections). Keep shared edits small and inside your own block so four branches
merge cleanly.

### 2.6 E: one key, many things (`core/interact.js`)

Anything the player can use (talk, pick up, open a chest, read the note) is OFFERED every step
with `game.interact.offer({ id, at, label, use, range = 2.2, priority = 0, key = 'E' })`. BASE
picks one (in range → highest priority → nearest; a tie keeps the last choice), shows
`hud.prompt(label, key)` and calls `use(game)` on E. Priorities: talk 1, pick up 2, story objects
3. Nobody else listens to `use` or writes the prompt. Enter (`chat`) is PEOPLE's own.

## 3. Events (`core/events.js`)

`bus.on(name, fn) → off`, `bus.once`, `bus.emit(name, payload)`. A throwing listener is logged and
never stops the others. Every name is in `EVENTS` (a test checks the code emits only known
names). Payloads always include the entities themselves (not ids) unless said; `at` is game time.

| event | emitter | payload |
|---|---|---|
| `game:ready` / `game:restart` | BASE | `{ session }` (restart: before teardown) |
| `game:pause` / `game:resume` | BASE | `{ reason }` (first reason in / last reason out) |
| `entity:spawn` / `entity:remove` | BASE | `{ entity }` |
| `camera:cutin` / `camera:cutout` | BASE | `{ target, until }` / `{}` |
| `hud:open` / `hud:close` | BASE | `{ id }` (a panel) |
| `combat:windup` | FIGHT | `{ attacker, kind, at, hitAt }` (every attack has a readable wind-up) |
| `combat:attack` | FIGHT | `{ attacker, kind, hit, at }` (the swing resolved) |
| `combat:hit` | FIGHT | `{ attacker, target, amount, kind, guarded, crit, at }` |
| `combat:miss` | FIGHT | `{ attacker, kind, at, dodgedBy?: 'roll'|'sidestep' }` |
| `combat:guard` / `combat:parry` | FIGHT | `{ entity, attacker?, perfect, at }` |
| `combat:roll` | FIGHT | `{ entity, dir {x,z}, at }` |
| `combat:stagger` / `combat:blind` | FIGHT | `{ entity, by, until }` |
| `combat:stamina` | FIGHT | `{ entity, stamina, staminaMax }` (on a change worth drawing) |
| `combat:down` | FIGHT | `{ entity, by, at }` (hp 0: beaten; a foe may be spared after) |
| `combat:spare` | FIGHT | `{ entity, by, witnesses: entity[] }` (the player let a beaten foe go) |
| `player:token` | FIGHT | `{ token, at, dist, sinceWindup, combo }` (§7.1) |
| `foe:seen` | FIGHT | `{ foe, first: bool }` (FIGHT shows the THREAT banner on first sight) |
| `foe:flee` / `foe:escaped` / `foe:return` | FIGHT | `{ foe, remembers: bool }` |
| `ai:learned` | FIGHT | `{ foeId, obs }` an observation crossed a threshold (§7.2) |
| `ai:predict` | FIGHT | `{ foeId, next, confidence, given }` (each new prediction) |
| `ai:intent` | FIGHT | `{ foeId, move, against, confidence, at, actsAt, to }` (§7.4: Foresight; `to` where the move takes it) |
| `ai:outadapted` | FIGHT | `{ foeId, predicted, actual, confidence, at }` |
| `ai:habit` | FIGHT | `{ foeId, key, peakShare, share }` a counted habit fell below half its peak |
| `xp:gain` | GROWTH | `{ amount, reason, total, at? }` (a report; only GROWTH emits it) |
| `growth:level` | GROWTH | `{ level, points }` |
| `growth:offer` / `growth:pick` | GROWTH | `{ cards, level, rerolled }` / `{ card, level }` |
| `growth:stats` | GROWTH | `{ stats }` (points spent) |
| `loot:drop` / `loot:pickup` | GROWTH | `{ item, at {x,z} }` / `{ item }` |
| `gear:equip` / `gear:unequip` | GROWTH | `{ slot, item }` |
| `ledger:meter` / `ledger:stage` | GROWTH | `{ value, max, reason }` / `{ stage, name }` |
| `ledger:line` | GROWTH | `{ text, obsKey, foeId, stage }` |
| `ledger:foresight` / `ledger:flicker` | GROWTH | `{ foeId, move, until }` / `{ personId, until }` |
| `ledger:open` / `ledger:close` | GROWTH | `{}` |
| `person:near` / `person:far` | PEOPLE | `{ person }` |
| `talk:open` / `talk:close` | PEOPLE | `{ person }` |
| `talk:say` / `talk:reply` | PEOPLE | `{ person, text }` / `{ person, text, source }` |
| `person:mood` | PEOPLE | `{ person, mood }` (the SHOWN word only) |
| `person:join` / `person:leave` / `person:attack` / `person:truce` | PEOPLE | `{ person, target? }` |
| `person:discord` | PEOPLE | `{ personId, strength, at }` (§10.4: never the intent) |
| `body:step` | BASE (the actors view) | `{ entity, foot }` a 3D body's foot touched down in its gait (SOUND's footfalls, §18) |
| `camera:lock` | BASE (main.js) | `{ target \| null }` the view locked on a foe (Q, middle, Tab) or let go (SOUND's click) |
| `person:speak` | PEOPLE | `{ person, text }` words said aloud over someone (a speech pop-up); SOUND murmurs in their voice (§18) |
| `story:beat` | PEOPLE | `{ beat, from }` |
| `story:deed` | PEOPLE | `{ kind: 'help'|'spare'|'promise-kept'|'promise-broken'|'hook', personId?, at }` |
| `item:pickup` | PEOPLE | `{ item: 'sealed-note' | … }` (story items, not gear) |
| `chapter:start` / `chapter:end` | PEOPLE | `{ chapter }` / `{ chapter, ending }` |
| `world:area` | WORLD | `{ area: 'edge'|'path'|'clearing', from, name }` the player walked into another place (§6.2) |

## 4. Input, renderer, camera

**Input** (`core/input.js`): actions only, never key codes. Held/pressed (per fixed step):
`forward back left right` (WASD, arrows), `light` (left mouse on the canvas), `heavy` (right
mouse), `roll` (Space), `guard` (Shift held; `input.pressedAt('guard')` for the parry window),
`use` (E: BASE's, §2.6), `chat` (Enter). Immediate listeners (`input.on(name, fn)`, also while
paused, never while typing): `escape` (BASE: close the top panel, else pause), `debug` (F3),
`ledger` (L), `inventory` (I), `character` (C), `pick1 pick2 pick3` (1 2 3), `reroll` (R).
Keys typed into a text box are never game actions; a click on a panel is never an attack.
`input.inject(action, down)` and `input.pointAt(x, y)` let bots press keys without a keyboard.
`input.enabled = false` turns game actions off.

**Renderer** (`render/renderer.js`): one WebGLRenderer (sRGB output, antialias, pixel ratio capped
at 1.5, `?quality=low` → 1), a `Scene`, a 45° `PerspectiveCamera`. The canvas fills the page; the
buffer follows the window (ResizeObserver + resize). No WebGL → a plain card says so (no crash).

**Camera** (`render/camera.js`): the 3D round's third-person action camera, §5a.4. The mouse
looks around (pointer lock: a click on the game takes the mouse, Esc frees it and pauses); the
look point follows the player on a frame-rate independent spring with a shoulder offset and a
little lead; the lens never goes inside a mesh (a sphere cast against the world's solids and
trees); Q or the middle button locks on a foe; the wheel zooms within 3.2..9.5 m. Cut-ins and
establishing shots keep their limits: `clampPose` holds a cut's or a shot's yaw within
`SWING_MAX` (0.42 rad) of the player's own view (`rig.baseYaw`) and pitch within
`PITCH_MIN..PITCH_MAX` (-0.32..1.1). `rig.setBase({ yaw, pitch, distance })` per place (the
resting pitch and distance). `game.cutin({ target, duration, distance, pitch, yawOffset,
letterbox })` → Promise: a short framed moment with letterbox bars (a threat first seen, a
finishing hit, the hook). `rig.shake(strength, seconds)` (now trauma), `rig.addTrauma(x)`,
`rig.kickFov(deg)`, `rig.look(dx, dy)`, `rig.lockOn(e)`, `rig.settings()`,
`rig.setSensitivity(v)`, `rig.setInvertY(on)`, `rig.groundAt(ndcX, ndcY)`,
`rig.toScreen(p, w, h)`. Input adds `lockon` (Q, middle mouse), `target` (Tab), `look` (mouse
movement while captured) and `lockchange`; `input.capture()` / `input.release()`.

## 5. Billboards and looks

(Since the 3D round the characters are 3D bodies behind this same interface, §5a; the
billboards below are the fallback: `?quality=low`, or a page without the models.)

`render/billboard.js` + `render/sheets.js` (BASE internals) turn Hearthlight's `paintHumanoid`
(`src/art/characters_humanoid.js`) and `paintCreature` (`src/art/creatures_art.js`) frames into
one sheet texture per look: nearest filtering, no mipmaps, binary alpha, a 1 px dark outer ring
(the outline that reads against the trees), a soft round ground shadow. A billboard faces the
camera's yaw, leans back half the camera's pitch (pivoting at the feet), shows the painted
direction (down/left/right/up) matching its facing relative to the camera (with hysteresis), and
plays the entity's `anim` from `animT` at `animSpeed`. 1 sprite px = 1/16 m (a grown-up ~1.5 m).

A look: `{ kind: 'humanoid', id, appearance: {…characters_appearance fields…} }` or
`{ kind: 'creature', id, key: <CREATURE_SPRITES key> }`, plus optional `scale`, `shadow`,
`anims`, `ring`. Give every look a unique `id` (the sheet cache key). `e.fx` (all optional):
`flash` 0..1, `flashColor`, `tint` (multiplies), `alpha`, `squash`, `lean`, `spin`, `lift`
(metres), `dir` (force a direction), `hidden`, `shadow` (0..1). `globalTint` (WORLD) lights every
sprite (dusk); `setLocalLight(fn)` (WORLD) adds the light where each one stands (§6.3). `game.view.of(e)` → its Billboard (`topOf()` for anchors). Characters are drawn
only this way. Never the series' style (round white heads, dot eyes, stick limbs, mitten hands).

## 5a. Real 3D: actors, animation, movement and the camera (the 3D round)

The author played the 2.5D game and asked for full 3D characters "like the map", movement "like a
really cool game", and a better camera. The flat sprites stay as the fallback (`?quality=low`, or
a page without the models); everything below sits behind the Billboard's interface, so combat,
the AI, the people, growth, the Ledger and the story did not change to get it.

### 5a.1 The models (`proto/assets/`, `render/actors3d/library.js`, `looks3d.js`, `extras.js`)

- Bodies: KayKit Character Pack: Adventurers 1.0 by Kay Lousberg (CC0): Knight, Barbarian, Mage,
  Rogue, Rogue_Hooded, one shared rig. The curs: the glTF sample Fox (CC-BY 4.0). Credits:
  `proto/CREDITS.md`. `scripts/proto_assets.mjs` downloads the exact files (raw.githubusercontent),
  checks their sha256, and writes one `.glb` per body (no animations, the atlas at 256 px,
  quantised geometry), ONE animation library for the shared rig (`anims.glb`: the 36 clips the game
  plays, control bones dropped, keys resampled), `cur.glb`, `clips.json` (each clip measured in
  Node: an attack's hit frame where the weapon hand is fastest, its raised `top` and `swingEnd`; a
  gait's ground speed from the planted foot) and `MANIFEST.json` (sources' and outputs' sha256).
  About 2 MB of models; the built page is 3.9 MB.
- The build puts the models in the page as base64 in a script before the game's
  (`window.__THORNWOOD_ASSETS__`, `scripts/build_proto.mjs`), so no game module imports a binary
  and every module stays importable in Node. `actors3d/index.js` parses them at boot in the
  background (`start3d`); until they are ready, and if they fail, characters are billboards.
- Looks (`LOOKS3D`, keyed by the look's `id`): body, height (a grown-up 1.75 m; the goblin 0.75 of
  that), which of the body's own pieces show (weapons, shields, hats, capes), the atlas repainted
  per person (`recolour`: swatch cells of the 8x4 gradient atlas, shading kept; a cloned texture
  per look), extras built in code and parented to bones (the goblin's ears, nose, eyes and crude
  blade; the peddler's satchel; the hunter's crossbow moved to her back; the curs' thorns), gait
  and attack clip overrides, the goblin's hunch (a bend of the spine, chest and head after the
  clips, taken off again before the next frame's where the mixer left those bones as they were: a
  clip that does not move them, the idle, or a clock that stands still in a pause or hit-stop;
  round 3's verifier A found it piling up 0.18 rad a frame, a waiting goblin's back spinning). Faces are the pack's.

### 5a.2 Animation (`render/actors3d/clips.js`, pure; `actor.js`)

- One controller per actor, people and foes alike (`createAnimState`): states `loco` (idle, walk,
  run blended by speed; strafe left/right and backpedal by the velocity in the body's own frame;
  a shuffle when turning in place), `guard` (Blocking; walking with a guard keeps the legs walking
  and the arms up: an upper-body copy of the clip), `attack`, `roll` (Dodge_Forward/Backward/
  Left/Right by the roll's direction relative to the body), `hurt`/`stagger` (Hit_A/B),
  `block` (Block_Hit), `dead` (Death_A/B, held), `cue` (one-shot gestures: PickUp on a pickup or
  loot, Interact on talking or sparing, Cheer on a level). Every change is a true crossfade (the
  outgoing state fades as fast as the new one comes in; weights always sum to 1): 0.07 s into an
  attack, 0.06 a roll, 0.05 a hit, 0.16 back to moving.
- No foot sliding: a gait's clip rate is ground speed / (the clip's measured speed × the body's
  scale), within 0.55..2.4.
- **Feet you hear** (round 3's join): `PLANTS` holds where each gait's toes touch down (a share of
  its loop, [left, right], measured on `assets/anims.glb`); as the leading gait clip (weight >=
  0.35, moving >= 0.3 m/s) passes one, the actor calls `onStep(foot, clip)` and counts `steps`;
  the actors view turns that into `body:step` (§3, §18). The cur's fox clips put a pair down twice
  a loop. **`actor.swingAt(busy)`**: the kit time its clip leaves the raised pose for the hit frame
  (`swingAt(busy, meta)`), where a swing's whoosh starts.
- **The combat kit decides timing; animation follows.** An attack's clip is time-warped
  (`attackKnots`, piecewise linear) so that: the wind-up lasts exactly the kit's (`start` to
  `hitAt`), reaching the raised pose early and holding it (readable); the measured hit frame lands
  exactly at `hitAt`; the swing (hit frame to `swingEnd`) plays inside the active window; the
  recovery returns to guard by `until`. A dash (the goblin's lunge) carries the body between
  `dashAt` and `hitAt` with the blade up. A feint raises and pulls back. Clips by move: the light
  combo chop → slice → stab, the heavy the two-handed chop; the goblin's stab and lunge the 1H
  stab, its dirt the throw; the sell-sword's cut and hack, the peddler's knife, the hunter's slash.
- The goblin's fairness shows: every foe wind-up (>= 0.3 s, FIGHT's rule) holds the raised pose,
  its crude blade glows red and its eyes turn red (`glint`), and the body takes a faint red; the
  curs rear their heads (procedural: the fox has no attack clips).
- The adapter (`Actor3D`) has the Billboard's interface: `root`, `update({ x, y, z, facing,
  camYaw, camPitch, anim, elapsed, speed, fx })`, `topOf()`, `heightM`, `dispose()`; from `fx` it
  keeps `flash`, `flashColor`, `tint`, `alpha` (the see-through), `hidden`, `shadow`, `lift`, and
  ignores the flat sprite's `lean`, `spin`, `squash`. The view (`render/actors_view.js`) also
  passes the entity, the game clock (interpolated like positions, so slow motion slows the clips),
  the guard and the light probe (a lantern's pool, the fire: the body's colour warms). The body
  turns on a critically damped spring and banks into turns at speed.
- `new Billboard(look)` returns a 3D body once the models are ready (`setActorFactory`); `{ sprite:
  true }` always gives the sprite, `{ shadow: false }` (the Ledger's Foresight ghost) a translucent,
  pale clone posed at the predicted move. The view swaps every billboard for its body when the
  models become ready.

### 5a.3 Movement (`entities/player.js`)

- WASD relative to the camera's view (locked on: relative to the line to the foe, W toward it, A
  and D round it, S straight back; round 3's verifier A); quick starts and stops (BASE's acceleration); the body turns
  fast (22 rad/s) and the 3D body eases the last degrees. Out of a fight (no engaged foe, no
  lock, no awake foe within 9 m), a walk that keeps going for 0.45 s becomes a run (5.2 m/s); in a
  fight the pace is the kit's 3.6 m/s. A hard turn while running sheds speed.
- Facing: locked on, toward the foe (WASD strafes and backs away facing it); an attack pressed,
  toward the locked foe, else the foe in front within a 0.9 rad cone and 3.4 m (soft assist), else
  where the player pushes, else where the camera looks (a fresh swing turns at once, and tracks
  its foe through the wind-up); else the way it walks. With the mouse free (not captured, or
  `?mouselock=0`), the old aim still works (the ground point under the pointer).

### 5a.4 The camera (`render/camera.js`, `render/aimview.js`)

- Mouse look with pointer lock: a click on the game takes the mouse (that click is not a swing);
  Esc frees it and pauses (the browser keeps Esc while the mouse is held); any panel, the chat and
  the pause free it. `rig.look(dx, dy)` turns the view at once. Sensitivity (0.2..3) and invert-Y:
  `rig.settings()`, `rig.setSensitivity(v)`, `rig.setInvertY(on)` (kept in localStorage
  `thornwood.camera`; a Settings screen calls these).
- Follow: the look point (1.78 m, just over the head) rides a critically damped spring (ω 9,
  frame-rate independent), leads where the player moves (0.28 s of velocity, at most 1.1 m), and
  sits 0.62 m to the player's right (the shoulder); pitch -0.32..1.1; the wheel zooms 3.2..9.5 m
  around the place's resting distance (WORLD's per-place numbers ×0.78; pitch ×0.8). After 1.3 s
  without the mouse while walking, the view eases behind the player (never while they walk toward
  the lens).
- Collision: a 0.3 m sphere cast from the look point back to the eye against WORLD's solids
  (cottages to their ridges, the fence, cart, woodpile, den, well, lanterns, rocks) and every tree
  of the seeded forest (trunks, an oak's three crown spheres, a pine's tiers, a thorn tree's
  crown), and the ground (hills): the lens comes in at once and goes back out slowly
  (`castCamera`, `cameraShapes`, pure, tested). WORLD's dissolve still thins what stands between.
- Lock-on (Q or the middle button; Tab the next, left to right on screen): an awake foe or a
  person against you within 16 m; the view turns to frame the player and the foe, pulls back with
  their distance, and a small diamond marks the foe. The view looks past the player's shoulder,
  turned `atan2(1.25 m, distance)` left of the line to the foe, within 0.12..0.95 rad: at the
  duel's range (about a metre) the goblin stands clear of the player's body on screen (round 3's
  verifier A: capped at 0.55 rad, the player hid a third to a half of a goblin a metre or less
  away, its wind-up behind their head). The keys go by the line to the foe, not this angle. It drops when the foe falls or is 22 m away.
- Shake is trauma (hits taken via FIGHT's `rig.shake`, heavy blows landed, guards, parries): the
  offset grows with trauma², smooth noise, decays in real time. A roll kicks the FOV by 5°.
- Cut-ins and establishing shots are WORLD's as before (§6.4): a cut frames the player and its
  subject around the player's own view (`rig.baseYaw` is now that view), within `SWING_MAX`; the
  hand-back eases over 0.9 s. The old clamp that kept billboards from being seen edge-on is gone
  from the follow view (cut-ins and shots keep theirs).

### 5a.5 Effects (`render/actors3d/fx3d.js`)

Slash trails (a ribbon between the hand and the blade's tip, drawn from just before the hit to
just after the active window), sparks on a guarded hit and more on a parry (with a white flash),
a short impact flash on a clean hit, dust on running footsteps, rolls, landings and a fall. Two
point clouds and one ribbon mesh: three draws in all. FIGHT's hit-stop and WORLD's slow motion
are untouched (the clips follow game time).

### 5a.6 Checks

`tests/proto_3d.test.mjs` (assets and licences, controller states and crossfades, gaits, the
time-warp against every kit move, the goblin's readable wind-ups, the camera spring, collision,
lock-on and assist, the adapter in Node with the real models). `scripts/proto_3d_check.mjs`
(Chromium 1280x720 and 1920x1080, real keys and mouse, pointer lock and the camera's API both):
walk, run, turn, roll, the combo, heavy, guard, lock-on, the lens never inside a mesh along the
cottages, trees and fence, cut-ins, talking, the chapter's key beats, frame cost.

## 6. The world (WORLD)

### 6.1 The place

Built from code (`world/layout.js`, pure data and functions, tested in Node). Metres, facing 0 =
north (+z, into the forest); the camera looks north, so +x is on the screen's LEFT.

| place | where | what stands there |
|---|---|---|
| `edge` The Village Edge | square x -15..15, z -10..9, around (0, 0) | three half-timbered cottages (west, east, back), a fence along z 9 with the gate at x 1 (half-width 2.3), lanterns, the peddler's cart (warmest light), a well, the hunter's woodpile |
| `path` The Forest Path | corridor z 9..31, half-width 5 around the bending dirt path (`pathX(z)`) | trees close on both sides, brambles, a boulder, a stump, a fallen log |
| `clearing` The Thornwood Clearing | circle (0, 40), r 13 | the goblin's den (9.6, 47.6), a campfire (-5.5, 45.5), the old thorn tree, standing stones, glowing caps |

Only the walkable region (square ∪ corridor ∪ clearing) can be walked; the forest around it is
scenery. `SOLIDS` (boxes and circles: cottages, fence runs, cart, woodpile, den, well, fire,
lanterns, rocks) block bodies; trunks of the trees nearest the walkable region also block sight.
The ground is exactly flat (y 0) everywhere one can walk and for 3 m beyond; hills rise past that.

### 6.2 The API (`world/index.js`, `game.world`)

`install(game)` returns:

- `root` (a THREE.Group in the scene), `bounds { minX, maxX, minZ, maxZ }`.
- `lightAt(x, z)` → `{ r, g, b }` the warm light a billboard there catches (1 = none).
- `groundAt(x, z)` → y (0 on walkable ground); `collide(e)` (push a circle out of solids, keep
  it on walkable ground; `solid: false` entities are left alone); `lineOfSight(a, b)` → bool;
  `walkable(x, z, margin)`, `nearestWalkable(x, z, margin)`; `colliders { boxes, circles }`;
  `route(from, to, r)` → `{ x, z }` the next point to walk toward (the target itself when the
  straight way is clear, else through the gate and along the path's centre line: `layout.js`
  `routeStep`, pure). PEOPLE's people and the ally walk by it, so nobody presses into the fence.
- `spawns` (each `{ x, z, facing }`): `player`, `peddler`, `hunter`, `bandit`, `person`, `foe`
  (the base placeholders), `gate`, `goblin`, `goblinReturn` (where it walks back in, remembering
  you), `rats[3]`, `chest[]`, `fire`, `den`, `flee[3]` (forest edges a fleeing foe runs for).
- `areas` (`edge`, `path`, `clearing`: `{ x, z, r, name }`), `areaAt(pos)` → name or null,
  `area` (the player's now).
- `addProp(kind, at { x, z, facing })` → handle: small things others place: `'chest'`
  (`handle.open()` lifts the lid), `'note'` (the wax-sealed note; the hook's cut-in frames it),
  `'bag'`; `handle.remove()`. `placed()` lists them.
- `shot(kind, subject)` → Promise | null: a cut-in by WORLD's presets (§6.4); `cinema`,
  `overlay` (§6.5).
- `update(dt)` (per step: the player's place, the camera's settle pose), `render(alpha, realDt)`
  (per frame: fog, light, shader clocks, establishing shots), `dispose()`, `debug()`.

Events: `world:area { area, from, name }` when the player walks into another place (each change
once; at the start once for the place the player stands in, `from: null`, whose name is not
written on screen).

### 6.3 The look

- Low-poly, flat-shaded, vertex-coloured meshes merged into a few draw calls (`world/kit.js`);
  trees, bushes, brambles, rocks, grass, flowers, fallen leaves and glowing caps are one
  `InstancedMesh` per kind (`world/flora.js`), seeded (`LAYOUT_SEED`): the same forest every run.
- Dusk: a sky dome with a low warm sun glow, stars and a moon (`world/sky.js`); ONE warm key
  light (the low sun, long shadows with narrow soft edges), a hemisphere fill and a faint cool moon fill from the
  other side. Fog colour, range, fill strength, the light on the billboards (`globalTint`) and
  the camera's settle pose blend per place (`world/palette.js` `PLACES`) as the player walks, and
  warm up near the campfire.
- Practical light: lantern and window glows, soft light pools on the ground, fireflies, chimney
  smoke, fire embers (`world/ambience.js`, point sprites, one draw each). The flat characters
  catch it: each billboard's tint is multiplied by the warm light where it stands (a lantern's
  pool, a lit window, the campfire; `lightProbe`, capped), through `setLocalLight` in
  `render/billboard.js`; `world.lightAt(x, z)` reads it.
- Wind: crowns, bushes and grass sway in the vertex shader (no CPU work).
- Never hide the player: anything between the camera and the player (a cottage wall, a crown)
  dissolves in an ordered dither around the line of sight, and so does anything right in front
  of the lens (`uFadeR`, off during establishing shots). The flat characters too
  (`world/see_through.js`, every drawn frame, so in cut-ins and under a card's shot as well): a
  PERSON or an ALLY that covers at least a tenth of the player's figure on screen from at least
  0.3 m nearer the lens, or stands so near the lens that it fills half the view, eases to alpha
  0.4 at FIGHT's see-through rate (12/s, §8) and back when it steps off the line. It measures the
  figures where the billboards draw them (leaning back by `TILT` of the pitch), and writes
  `e.fx.alpha` only while it is 1 (or unset) or still its own last value (`data.world.see`): an
  opacity another system set (a fading body, a ghost) is never touched. One rule with FIGHT's
  (round 2's merge): nothing hides the player, nor the foe the player fights (`combat.engaged()`,
  its wind-up): a person or the ally in front of either thins to 0.4; a FOE in front of either
  (the goblin slipped round to the lens's side of you, a cur in front of the goblin), or a person
  fighting you, thins only to FIGHT's 0.55 (`SEE.foeAlpha` = `SEE_THROUGH.alpha`), so its own red
  glint still reads; the foe you fight never thins for standing behind someone; a beaten foe's
  body is FIGHT's to fade. The rate and the foe's alpha are imported from FIGHT, never copied.
  Measured before the join (Node, the duel bots at the typical build, a real rig): the goblin
  covered the player from nearer the lens in 2 to 5% of fight frames, and nothing thinned it.
- Cost: the casters stand still (the flat characters have their own round shadows), so the
  shadow map is redrawn only when its square re-centres (the camera's look point moved 3.5 m),
  or when a placed prop appears, goes or moves; the camera's far plane is 100 m while the world
  is up (the fog ends by 82 m). `?quality=low`: no shadows, fewer instances and particles.
  Measured with `scripts/proto_world_check.mjs` (§6.6).

### 6.4 The camera's feel and the cut-ins

`render/camera.js` `CAMERA`: base yaw 0.2, pitch 0.42, distance 8.6, look point 1.05 m above
the feet, look-ahead 1.5 m toward the aim, follow 6.5/s, swing 2.0/s with a 0.3 dead zone, wheel
6..14 m. Per place (blended): edge `{ yaw 0.2, pitch 0.40, distance 8.6 }`, path `{ 0.16, 0.42,
8.4 }`, clearing `{ 0.22, 0.47, 9.4 }`. Limits (`clampPose`, unchanged): yaw within ±0.42 of
base, pitch 0.30..0.78, any pose 4.5..14 m. `rig.cutin` also takes `rate` (1/s, how fast it
moves to its framing), `focus` (0..1: where between the player and the subject it looks) and
`height`; it pulls back to keep both in view. It also takes `kind` and `priority` (default 1): a
running cut-in is never replaced by one of lower priority (that call resolves `false`), an equal
or higher one replaces it. WORLD's presets carry 1..3, so when two modules frame the same moment
(say FIGHT's own `game.cutin` on the goblin's first sight, priority 1, and WORLD's `threat`, 2),
WORLD's framing stands whichever asked first. `rig.endCut()` ends one now. `rig.setShot(shot |
null)`: WORLD's real-time establishing shot (`{ target, yaw, pitch, distance, weight }`, blended
over the follow pose, every pose through `clampPose`).

WORLD makes the big moments itself, from facts on the bus (`world/cinema.js`), so FIGHT, GROWTH
and PEOPLE need not ask. **One cut-in system** (merged): nobody else calls `game.cutin` while a
world is there. FIGHT's goblin taunts on first sight and WORLD frames it (`threat`); a beaten foe
gets WORLD's `finish`; the Ledger's awakening and stage-ups call `world.shot('ledger', player)`;
the story reads the sealed note through `world.shot('hook', { pos })` (WORLD's own hook on
`item:pickup` then finds a cut-in running and stays out). Each module keeps a plain `game.cutin`
only for a game with no world (`!game.world?.shot`).

| kind | when | framing |
|---|---|---|
| `threat` | `foe:seen` first sight of a learning foe (`ai.learners()`, tag `learner`, or a goblin) | 1.6 s, close on the foe |
| `threatSmall` | first sight of a warm-up foe's kind, once a session | 1.0 s |
| `return` | `foe:return` | 1.7 s from the other side |
| `finish` | `combat:down` (or FIGHT's `combat:finish`, a beaten foe struck down for good) of a foe by the player, when it is a learning foe or the last foe near: a 110 ms hit-stop, then 0.3x slow motion easing back over 1.25 s, a small shake | 0.6 s, close |
| `hook` | `story:beat 'hook'` or `item:pickup 'sealed-note'`: frames the note placed with `addProp('note')` near the player (it glints on the ground) | 2.6 s, close, from above |
| `ledger` | only on request (GROWTH: `world.shot('ledger', player)` at a stage-up) | 1.7 s |

Each cut takes the side, within the swing limit, from which the player and the subject stand
furthest apart on screen (`sideOffset`), so one flat character never hides the other or the
note. A cut-in never starts under a pausing panel (the hook excepted), a lesser one never cuts over a
running one, and none starts within 1.2 s of the last unless it is a finish or the hook. Slow
motion writes `loop.timeScale` cooperatively: only while the scale is 1 or its own value, and
puts back 1 only if the scale is still its own (FIGHT's hit-stop must do the same).

Establishing shots (real time, while the game is paused behind a card): the **intro** looks from
just inside the gate up the forest path into the dark wood (the gate's lanterns flank the title;
the people of the square stand behind the lens, so none is cut by the frame) and creeps toward the
trees while the title and the how-to are up, then glides back into the follow pose on
`chapter:start` (or once play runs with no card up); the
**end** rises behind the player on `chapter:end` (after 1.1 s) and keeps the player in the
upper part of the frame, above the end card. The intro does not run with `?skipintro` or after
Play again.

### 6.5 Words over the canvas (`world/overlay.js`, `styles/world.css`)

- A place's name is written softly at the bottom right as the player enters it; a soft vignette
  frames the view.
- Card dressing: PEOPLE opens the cards with `hud.card`; WORLD styles them by class: the title
  card `className: 'tw-card-chapter'` and the end card `'tw-card-end'` stand open over the
  establishing shot (no box: a gilded kicker, the title in Pixelify Sans, a rule, the lines, a
  quiet × in the corner); the how-to card `'tw-card-howto'` gets WORLD's key map (keyboard and
  mouse drawn as keycaps, two columns) put in above its buttons, and its key-list lines are
  hidden by CSS once the map is in. The key map never names the Ledger (it does not exist for
  the player until it wakes); GROWTH says L when it wakes.

### 6.6 Checks

`tests/proto_world.test.mjs` (Node): layout, walkable region, solids, sight lines, the flat
ground, spawns on walkable ground, the world installing with its whole API and few draw calls
and leaving nothing behind, `world:area` once per place, props, cut-in presets within the
camera's limits, slow motion's cooperative rule, the hook framing the note, the how-to key map,
no `Math.random` and no series wording. `scripts/proto_world_check.mjs` (Chromium, 1280x720 and
1920x1080, keys and mouse): the intro and how-to, the walk from the square to the clearing,
solids, the camera's swing and zoom limits, the dissolve, every cut-in, the end shot, frame
cost, restart without leaks; screenshots `world-*.png`.

Headless note for every builder's checks: a software renderer (SwiftShader) draws the full world
at about 7 fps at 1280x720 (fewer at 1920x1080), and the loop takes at most 5 steps a frame, so
game time runs slower than the wall clock there. Wait on the game's own clock
(`window.__thornwood.loop.time`), never on a guessed number of milliseconds. Frame cost is
measured as the game's own JavaScript per frame, which is what a real computer pays.

## 7. The learning foe (FIGHT)

Files: `ai/opponent_model.js` (pure), `ai/goblin_brain.js` (pure, seeded), `ai/warmup_brain.js`,
`ai/perception.js` (the delayed view), `ai/foes.js` (kinds and their numbers), `ai/memory.js`
(§12), `ai/bots.js` (test players: never bundled into the game), `ai/index.js` (the system).

`game.ai`: `spawn(kind, at, opts)` → entity (`'goblin'` the Thornwood Goblin, 40 hp, learns;
`'bramble'` a Bramble Cur, 9 hp, the warm-up foe that does NOT learn), `foes()`, `learners()`,
`snapshot(foeId)`, `memory()` (the saved model or null), `forget()` (clears it), `model(foeId)` and
`brain(foeId)` (tests only), `test` (a bot hook and the fairness record; never seen by a player).
A foe's `data.ai.mode`: `idle` (asleep until it sees you: sight range and `world.lineOfSight`; a
learner that sees you while a warm-up foe fights you within 10 m, or is about to, stays idle and
watches: the curs first, then the goblin; it wakes at once when you come within 4 m or strike it),
`fight`, `home` (you left its leash), `flee`, `hold` (held still by the story or a check: no
brain, no sight). With BASE's placeholder story (this branch alone) the AI stages the clearing
itself (three curs, the goblin) and brings an escaped goblin back after 40 s; with PEOPLE's story,
the story calls `spawn()` at its beats and decides when it comes back.

### 7.1 What the opponent model receives

FIGHT's combat emits `player:token` for every player action: `{ token, at, dist (metres to the
engaged foe), sinceWindup (seconds since that foe's last wind-up, or null), combo (1..3 for
light swings), mash (a light pressed before the combo's window), foeId }`. Tokens: `light heavy
roll-left roll-right roll-back roll-forward guard step-in step-out wait` (wait: nothing for 0.8 s
within 3 m; roll sides are relative to the foe you face). The model (`ai/opponent_model.js`) is
pure, deterministic and testable in Node: n-gram orders 1 and 2 (blended with the unigram),
openers (the first action after 1.4 s without one; an answer to a wind-up is a reaction, never
an opener), reactions within 1 s of its wind-up (roll, guard, trade, none) with their delay,
roll sides, preferred spacing (close < 1.5 m <= mid < 2.3 m <= far), mashing, patience (waiting
or guarding within 3.2 m). Each observation keeps a RAW count (what the Ledger may quote) and a
decayed weight (×0.92 per new sample of the same kind), so shares and confidence follow a player
who changes, while counts stay honest. Confidence = smoothed share × evidence × dominance: a coin
flip is never a habit. It also keeps the BEAT of chained light swings (`beat()`: how long from one
chained swing to the next, how evenly, how long after a third swing the next begins; an uneven
rhythm is no beat) and the cadence of rushed ones (`flurry()`), and every guess it made
(`predictBefore(cut)`: the n-gram's guess as it stood after the last token at or before `cut`; a
brain asks with `cut = now − its reaction delay`, so it never knows a press it has not seen yet).
`model.toJSON()` / `fromJSON()` (§12; the beat and the flurry are kept too). All numbers in `MODEL`.

### 7.2 What the opponent model publishes (the Ledger reads this, nothing else)

`game.ai.learners()` → foe ids with a model. `game.ai.snapshot(foeId)` → a read-only copy:

```js
{
  foeId, name, alive, remembers,          // remembers: came back with a saved model
  samples,                                // tokens seen
  observations: [{                        // strongest first; only what the model really holds
    key,                                  // stable id, e.g. 'opener:light', 'after:light>light', 'roll-side:left',
                                          //   'reaction:guard', 'spacing:close', 'mash', 'guard:patient'
    kind,                                 // 'opener' | 'next' | 'roll-side' | 'reaction' | 'spacing' | 'mash' | 'guard'
    subject,                              // the token or value it is about ('light', 'left', 'light>light' …)
    count, share, confidence,             // raw count, share of its kind (0..1), confidence (0..1)
    plan,                                 // the counter it uses now, a PLAN code or null
    since,                                // game time first seen (-1: remembered from an earlier run)
    delay?,                               // reactions: seconds after its wind-up (EMA)
    mean?,                                // spacing: metres (EMA)
  }],
  prediction: { next, confidence, given } | null,
  counters: { [PLAN]: { active, uses, landed, missed } },  // uses: commitments (follow-ups count);
                                                            // landed: hits and dodges it was for
}
```

PLAN codes (the Ledger turns them into words): `sidestep-first-swing`, `stab-recovery` (into the
recovery after a mash), `sidestep-second-swing`, `lunge-impatient` (against a patient guard),
`circle-to-roll-side`, `dirt-on-guard`, `keep-distance`, `close-in`, `punish-heavy-windup`,
`feint-bait`, and the five its predictions drive (§7.3): `slip-the-beat`, `wait-out-flurry`,
`outstep-heavy`, `meet-the-roll`, `flank-guard`. A plan is set once it is SURE of the observation:
`sureOf(confidence, count) = confidence × (1 − exp(−count / n))` >= 0.3 (`PLAN_MIN`, `SURE`:
it bets on a habit only as far as it has seen it; n is 20 for the rarer moves, how you open, which
way you roll and how you answer its wind-up, and 12 for the rest; a 'next' observation's
confidence carries its own evidence and is used as it is): `opener:light` → `sidestep-first-swing`, `opener:heavy` →
`punish-heavy-windup`, `opener:guard` and `reaction:guard` → `dirt-on-guard`, `roll-side:*` →
`circle-to-roll-side` (once the timing is known too), `reaction:roll` → `feint-bait` (the lunge
once the side is known), `mash` → `stab-recovery`, or `wait-out-flurry` when its share is >= 0.5
(`FLURRY`: a flurry), `guard:patient` → `lunge-impatient`, `spacing:close` → `keep-distance` and
`spacing:far` → `close-in` (neither while a flurry or a beat is known: their own range may take
its place), and what follows what: `after:light>light` → `slip-the-beat` (when the beat is known and no flurry is),
`after:*>heavy` → `outstep-heavy`, `after:*>roll-<side>` → `meet-the-roll` (or
`circle-to-roll-side` when that side is the one it knows), `after:*>guard` → `flank-guard`
(`planFor` in `goblin_brain.js`; the brain uses exactly these). `ai:learned` fires when an
observation is new or its count crosses 3, 5, 8, 12, 17, 23, 30, 40, 55, 75, 100. `counters`
are true counts: `uses` every committed move made for the plan (follow-ups count), `landed` its
hits, the dodges a hop was for and the dirt that found your eyes, `missed` its hesitations and
whiffs rolled from the miss chance (a blow's whiff is counted from `combat:miss { whiff }`: round 2's
verifier A; before, only hesitations were).

### 7.3 Brains

`e.brain = { think(view) → decision }`, called about every 0.1 s by `ai.update`. `view` is what
it may know: itself, the PLAYER AS SEEN AT LEAST 220 ms AGO (`ai/perception.js`: a buffer of the
player's past; +0.15 s while the foe is staggered or hurt), distance,
line of sight, `model`, `time`, its own forked `rng`. The model its brain reads is what it has
SEEN, the same delay late: each learner keeps two (`ai/index.js`): `model`, everything it has
heard (the snapshot, the Ledger, its memory), and `seen`, fed your actions and its own wind-ups in
order once they are its delay old (`feed`, at each think; `ai.test.seenModel(id)`). Before round
2's verifier A the brain read the live model: in about a third of its thinks it held a press it had
not seen yet, and in 1–4% what it concluded (a known opener, a roll side, a flurry) rested on one. A decision: `{ action: 'approach' | 'circle'
| 'back-off' | 'stab' | 'lunge' | 'feint' | 'dirt' | 'sidestep' | 'flee' | 'hold', move {x,z},
face, aim, plan, against, confidence, miss, tell }`. The brain never touches the player: actions go
through `game.combat`. The goblin (a utility brain) scores every choice; a prediction's
confidence raises its counter's score. The view also carries `room(x, z)` (can a body of its size
stand there: WORLD's walkable ground, clear of solids) and `canFlee`: it hops and circles to the
open side (never into the clearing's rim or a rock) and aims a roll-lunge where a wall stops your
roll; its moves (approach, circle, back off, home, flee) steer round what blocks the way. It punishes mashing (a sidestep timed to the next swing,
a stab into a fumbled swing's recovery), circles to where a habitual roll ends (its lunge timed to
the end of the roll's untouchable moment), baits and sidesteps a habitual opener, throws dirt at
a guard that waits, and grows impatient against a patient player (a committed lunge that leaves
it open: how a patient player wins). It flees below 30% health when you are healthier.

**Predictions drive counters.** Every think it takes the n-gram's guess of your next move as it
stood when it last saw you (`model.predictBefore(now − its delay)`) and, when that guess is sure
enough (>= `PLAN_MIN`), prepares for it inside the fairness rules:

| what it expects | plan | what it does |
|---|---|---|
| a steady beat of chained light swings (`beat()`) and a light swing next | `slip-the-beat` | from the last swing of the chain it saw, it counts on by your beat to the next blow and SLIPS it: a crouch (>= 0.15 s), then a hop aside timed so its untouchable moment covers that blow, its stab winding up through the hop (0.3 s, the glint), a dart into the swing's recovery. It trades no plain blow with a rhythm it knows and hovers at the edge of your reach (1.8–2.4 m) |
| a flurry (most swings rushed) | `wait-out-flurry` | each rushed swing starts as the one before (or the reel its stab caused) ends: it slips them one by one, staying in your reach (1.2–1.9 m), and strikes the stumble after each |
| a heavy next | `outstep-heavy` | it steps back out of the heavy's reach as it winds up, then stabs (or lunges) into the long recovery of the blow that found nothing |
| a roll to one side next | `meet-the-roll` | its lunge goes where that roll ends, timed for the end of the roll's untouchable moment (the reaction model's `circle-to-roll-side` does the same once it knows both the side and the timing). Where the roll ends: a roll into the clearing's rim or a rock slides along it, as a body does (`slideAlong`); it lunges only at an end within its dash and blade (`lungeReach`: 3.6 + 1.25 m) and, from farther (a roll straight back), closes in first (no commitment) |
| a guard next | `flank-guard` (and `dirt-on-guard`) | dirt in your eyes when it is ready (a guard does not stop dirt); while you are blind, or its dirt is not ready, it rounds to the side your guard leaves open and stabs from there |

Its opener counter is a slip too: it knows where you open from, so it times the hop to the moment
your first swing (or heavy) will land and the stab lands in its recovery, just beyond the reach
of the next swing of your combo (`SLIP.land` 2.4 m), and after a slip's dart it springs back out
of the reach of the swing that follows (`SLIP.retreat`). A plain stab trades badly with a free hand
(your light swing winds up in 0.13 s, its stab in 0.3 s and more): it stabs only a body that is
busy (rolling, blocking, recovering), and only an opening that lasts until its stab lands (it
knows how long a reel or a recovery lasts). Against a roller it does not know the side of, it
feints again and again (`feint-bait`) and strikes for real once it has seen you roll three times
in 3.2 s (`WINDED`: rolls cost stamina). It throws no plain lunge from afar at one it knows rolls
away from its wind-up. It bets on a habit as far as it has seen it (`SURE`,
§7.2): its counters come late against a habit seen a handful of times, surely against one seen
dozens of times, so a fixed habit wins its first rounds and loses later ones.

Fair (`FAIR` in `goblin_brain.js`): reaction >= 0.22 s (+0.15 s while staggered or hurt); a miss
chance `max(0.15, 0.55 − 0.6 × sure)` on every committed move: an attack whiffs, a sidestep or a
slip (one committed move: the hop and its stab) is a visible hesitation; every attack winds up
for at least 0.3 s with a red glint and a drawn-back pose; a sidestep and a slip crouch for at
least 0.15 s first; stamina limits it; predictions only from the model as it stood a reaction
ago. The curs (`warmup_brain.js`) bite on a rhythm and never read a model. The bots that play the
player (`ai/bots.js`) see what a person sees: no wind-up and no opening through thrown dirt.

Measured at the build you meet it with (§7.6), 12 rounds against one goblin per bot, 8 seeds
(`node tests/proto_duel_sim.mjs`; `tests/proto_fight.test.mjs` asserts these): a masher wins
<= 30% (<= 20% from round 4), the fixed habit (light opener, roll left) >= 60% of rounds 1–3 and
<= 30% of rounds 7–12, a steady clicker on the combo's beat <= 35% of rounds 7–12, a varied
player >= 75%, a patient one >= 70%, a changer (it switches its habit whenever the goblin counters
it twice in a row: what a player reading the Ledger does) >= 65%. The game's lesson: read what
it learned, change, win. Measured too since round 2's verifier A (16 goblins): the same habit
with a roll straight BACK wins 0.90 of rounds 1–3 and 0.53 of rounds 4–12 (0.65 before its fixes:
the goblin aimed at roll ends it could not reach); a roll back outruns most of what a goblin can
do, a weak spot left open (`tests/proto_r2_verify_a.test.mjs`).

### 7.4 Foresight (what FIGHT publishes for the Ledger's stage 3)

When a brain commits to a move BECAUSE of a prediction with `confidence >= 0.6`, FIGHT emits
`ai:intent { foeId, move, against (the predicted token), confidence, at, actsAt, to }` at the
moment it commits, never earlier, with `actsAt - at >= 0.15 s`. `to { x, z }` is where the move
takes it: a hop to the side it really chose (a slip: where its hop lands; `actsAt` the hop), a
lunge's or a stab's dash toward its real aim (a lunge for a habitual roll goes where the roll
ends), its own spot for a feint or dirt. FIGHT does not draw it; the Ledger
decides (§10.3). `ai:outadapted` fires when a prediction with `confidence >= 0.5` was wrong (the
player did something else); `ai:habit` when a counted habit's share fell below half its peak.

### 7.5 The THREAT banner, flight, memory

On a kind's first sight FIGHT shows `hud.banner({ kicker: 'Threat', title: <name>, sub, tone:
'threat' })` (`foe:seen { first }`); the goblin's sight also gets a short cut-in (the banner stays
visible under the letterbox) and its sub reads "It remembers you" when it came back with a saved
model. A fleeing goblin runs for the forest's edge (WORLD's `spawns.flee`: the one leading most
away from you, kept while it runs), steering round rocks and the den; it escapes when it is 17 m
from you, or reaches that edge more than 6 m ahead of you: `foe:escaped`, its model saved (§12). A
learning foe gets away at most ONCE a run (`view.canFlee`): back again it fights to the end, so
the chapter's note always comes. The story brings it back from `spawns.goblinReturn` after 45 s. Sparing a beaten goblin (E, `combat:spare`) also lets it go with its
memory; finishing it (`combat:finish`) forgets it.

### 7.6 It grows with you (a real duel at the build you meet it with)

Measured with the chapter bot (`tests/proto_chapter_sim.mjs`, 10 first runs at a person's pace):
the player meets the goblin at **level 3** (60 XP: three curs, the hunter's errand, the promise
kept), with 4 stat points, 2 picked cards and 0 to 2 pieces of plain or fine gear. With a person's
points spent and the strongest common picks (Strength 2, Vitality 2, Keen Edge, Thick Skin, a fine
Wolftooth charm: `BUILDS.typical` in `tests/proto_duel_sim.mjs`) that is 56 health and 5.5 a light
swing against 30 and 3 at level 1: nearly twice as strong both ways, so a 40-health goblin lost to
any habit (measured before this rule: a masher and the fixed habit won 99–100% of 12 rounds).

The rule (`GROWS` in `ai/foes.js`): a learning foe grows by PART of what the player's levels
have given them, read as the fight feels it: its health follows how much harder your light swing
hits than a new player's (3), its blows follow how much more health you have than a new player
(30), each by `share` 0.7 of the gain (`1 + 0.7 × (yours / new − 1)`, at most 2.5), and never
less than a small floor by level alone (`perLevel`: +0.15 health, +0.1 blows a level above 1).
At the typical build (56 health, 5.5 a swing): ×1.58 health (63), ×1.61 blows (a stab of 6.4); at
level 3 with nothing spent: the floor, ×1.3 health (52), ×1.2 blows. Why: the duel
should take about as many of your blows, and you should stand about as many of its, as a new
player's duel does, minus the part that is yours: growth still pays (the same bots at level 1
with no gear do worse: fewer wins and less health left, `tests/proto_fight.test.mjs`) while what
it learned decides the duel: a learned habit costs more than stats can pay. Why not the level
alone: a level's points left unspent, or picks that are not blows or health, would make it
stronger while you are not (with a level-only rule a level-4 player with nothing spent met a
level-4 goblin and fell in the chapter's browser check); what it reads is what you carry. Why the
floor: without it the chapter bot (it never spends its points) beat a 40-health goblin before the
fourth minute, so its fight ended before the Ledger could wake (§10.1; since round 2's merge the
Ledger also wakes in the quiet after such a fight, but a duel should not be over that soon). It is
set when it spawns and again whenever it stands at full health about to fight (it wakes, it went
home and rested, you got up), never mid-fight. A check or a scene that sets a learner's numbers by
hand grows it first for the player as staged (`ai.test.grow(e)`), then sets them: its wake keeps
them (round 2's merge: GROWTH's browser check gave a goblin 9999 health before its wake regrew it
to 40, and it fled). XP before it is unchanged (GROWTH's numbers).

## 8. Combat (FIGHT)

`game.combat`: `attack(e, 'light'|'heavy')` (a foe: a move of its kit, `{ aim, target, miss,
plan, against, confidence, windup }`; `target`: the id of whom the blow is for, kept on its busy
state; FIGHT's foes name the player, PEOPLE's fighters whoever they strike), `roll(e, dir)`, `guard(e, on)`, `damage(target, amount, { source,
kind, dir, crit })` → dealt, `canAct(e)`, `isGuarding(e)`, `isRolling(e)`, `isInvulnerable(e)`,
`engaged()` → the foe the player fights now, `blind(target, by, seconds)`, `stagger(e, seconds)`,
`spare(foe)`, `retry()`, `phaseOf(e)` → `'windup' | 'active' | 'recover' | null`,
`blindedUntil(e)`, `comboState()` → `{ step, open, fumbled }` (the HUD's pips; checks). FIGHT
reads the player's input (`game.input.pressed('light')`…) in its update, before integrate. The
numbers live in `combat/kit.js`:

- Light (left click): three swings; a press in the combo window (late in a swing's recovery or
  0.38 s after it) chains the next; a press before it is a MASH: the swing fumbles (+0.28 s
  recovery, the goblin's opening) and the next starts over at 1, sloppier (×0.6 damage, never a
  crit). The third swing staggers and pushes. Three pips under the bars show the chain; the next
  one glows while a press would chain.
- Heavy (right click): a 0.5 s wind-up, breaks a guard, staggers; one that finds nothing
  overreaches (+0.3 s recovery: a stumble, like the goblin's lunge). A blow that lands in the
  target's own recovery is a counter (×1.5, and the target reels 0.4 s), both ways.
- Roll (Space): in the move direction (a back-step standing still), 0.4 s, untouchable for the
  first 0.26 s, 24 stamina.
- The goblin's slip (`GOBLIN_KIT.slip`, after its 0.15 s crouch): a hop aside (0.28 s, untouchable
  0.27 s) while its stab winds up (0.3 s, the glint), then a dart in (0.08 s); one that lands
  springs back at once (0.1 s recovery), one that finds nothing recovers in full (0.42 s).
- Guard (Shift held): frontal (1.35 rad), drinks stamina per point blocked, slows you; a heavy
  or an empty bar breaks it. A guard pressed within `parryWindow` (0.15 s) before a hit parries:
  no damage, the attacker staggers 0.85 s.
- Hurt: a short stun, knock-back that slows; stamina comes back after 0.55 s of not spending it.
- Falling: hp 0 → `combat:down`; after a breath a "You fell" card (pauses, closable) offers Get up
  (back a little way, full health, a moment untouchable, `combat:retry`; the goblin keeps what it
  learned) or Play again (`game.restart()`). Its words (`fallenLines`) name who stands over you, a
  person by name ("Isolde Varrow stands over you."), and speak of learning only when that foe
  learns (the goblin): the curs and the people learn nothing.
- Who can strike whom: people at peace (team `village`) are never struck; a person against you
  (team `outlaw`: the bandit, anyone turned hostile) can be fought by you and your ally; foes of
  the wild leave people alone. A person who fights is armed with FIGHT's kit:
  `combat.arm(e, role)` → weighted moves from `PERSON_KITS` (`ai/foes.js`): the bandit's cut
  (0.38 s wind-up) and guard-breaking hack (0.7 s), the peddler's knife (0.42 s), the hunter's
  hatchet (0.35 s), each with the red glint and a recovery to punish. PEOPLE picks the move.
- A beaten goblin can be spared (E, priority 3, within 14 s) or finished (`combat:finish {
  entity, by, witnesses, at }`); curs fade away. `combat:spare` and `combat:finish` name the
  people who saw it (`witnesses`: persons and allies within 16 m with a line of sight).
- The view: the player's sprite thins to alpha 0.55 while the foe it fights stands just beyond it
  in the camera's line (`SEE_THROUGH`), so a close foe's wind-up is never hidden behind you.
  Whoever stands in front of you, or of the foe you fight, thins too (WORLD's, §6.3: a person or
  the ally to 0.4, a foe only to these 0.55), at this same rate.
- The HUD (`combat/hud.js`, `styles/fight.css`): health and stamina with a lagging damage bar
  (slot `fight`), the combo pips, the engaged foe's name and bar (slot `foe`), the murk of thrown
  dirt, a red edge when hit, damage pop-ups, the THREAT banner (BASE's `hud.banner`), and the
  edge marks: a foe out of sight (behind you, past an edge, or only its head in the bottom 12% of
  the view) winding up a blow AT you (its `target` is you; or, when its maker names no target,
  its aim within 2.5 m of you, or facing you within 0.8 rad; within 9 m) shows as a small red arrowhead at the screen's edge where it stands, from its
  `combat:windup` to the blow, then fades (`EDGE_MARK`, `windupAt`, `edgeSpot` in `combat/hud.js`).
  It says only what the red glint would say on screen: where, and that a blow comes; never the
  move, a plan or anything early. Hidden while the game is paused and under a cut-in, and it fades
  with thrown dirt's murk (near-black at the screen's edges, where a glint is lost too: round 2's
  verifier B found it glowing through the murk, pointing at the unseen foe).

Events FIGHT adds to §3 (in its block of `core/events.js`): `combat:finish { entity, by,
witnesses, at }` (a beaten foe struck down for good), `combat:retry { entity, at }` (the player
got up).

### 8.1 How growth reaches combat

FIGHT reads numbers ONLY through `game.mods` (§9.3), never from `game.growth`:
`mods.value(e.id, 'damage', base)`, `'heavyDamage'`, `'attackSpeed'`, `'critChance'`, `'hpMax'`,
`'staminaMax'`, `'staminaRegen'`, `'rollCost'`, `'rollIframes'`, `'guardCost'`, `'parryWindow'`,
`'damageTaken'`; flags `mods.flag(e.id, 'riposte')` etc. (§9.4). When `mods.onChange` fires for
the player, FIGHT recomputes `hpMax`/`staminaMax` (keeping the current share). `moveSpeed` is
applied by BASE's integrate. Each flag's strength is in `kit.js` (`RIPOSTE`, `ROLL_SLASH`,
`SECOND_WIND`, `HEAVY_THIRD`, `QUICK_STEP`, `IRON_GUARD`, `BLEED`, `DIRT_WISE`, `LAST_STAND`);
`sureFooting` keeps a guarding player from light-hit stagger. A test checks every flag in `FLAGS`
changes combat.

## 9. Growth (GROWTH): three ways to get stronger

Files: `growth/data.js` (every number and word: the XP curve and sources, the stats, the cards,
the gear; tune here), `growth/core.js` (the rules, pure, tested in Node), `growth/panels.js` (the
corner chip, the pick, C and I), `growth/index.js` (wiring: the bus, the HUD, `game.mods`, loot on
the ground, chests), `styles/growth.css`.

1. **Loot**: foes and the world's chests drop gear (weapon, charm, boots), rarity `plain | fine |
   rare`, a stat or a small effect; the inventory and equipment panel (I); icons painted by
   `src/art/items_art.js` (imported, not edited). Better gear feels better at once: a pick-up
   into an empty slot is worn at once, and equipping shows what it does.
2. **Levels and stats**: XP → levels (curve 20, 30, 40, 50, 60, 75, 90: level 5 at 140 XP, 6 at
   200; measured with the chapter bot, a first run at a person's pace gives 150 to 200 XP, 4
   level-ups, more with more fighting),
   2 points a level to spend in the character panel (C): Strength (+0.5 light, +1.2 heavy damage a
   point), Agility (+6 stamina, rolls 1.5 cheaper, swings 4% faster), Vitality (+6 health), Focus
   (+10 ms parry window; once the Ledger is awake also its reach +2 m, clarity +0.5 and Foresight
   +40 ms). The − button takes back only points spent since the panel opened.
3. **Pick 1 of 3** on every level-up (§9.2).

### 9.1 XP comes from facts

GROWTH listens and decides the amounts (`XP` in `growth/data.js`); nobody else hands out XP:
`combat:down` of a foe by the player or by an ally at your side (team `player`: the hunter's blow
is yours to learn from) (10; the first learning foe beaten in a run 60 (even if it had fled and
come back), 35 when one is beaten again; a person 20), `combat:spare` (20), `ai:outadapted` (4, at most 20 times a run), `ai:habit` (10),
`foe:escaped` of a learner (8), `story:deed` (help 15, spare 15, promise-kept 15, hook 30,
promise-broken 0). `mods 'xpGain'` multiplies. It emits `xp:gain` (a report, for pop-ups) and
`growth:level`. Two levels at once queue two picks.

### 9.2 The level-up pause and the 1-of-3 pick

On a level-up GROWTH opens the pick at once when calm, else at the next LULL of the fight (no
blow winding up or landing within 8 m of you in the last 0.9 s, you not mid-swing or mid-roll, no
cut-in running nor ended in the last 0.6 s, so the card a cut-in leads to (the hook's) comes
first; the corner's Level up chip opens it any time), so it never freezes a fight
mid-wind-up; nor during the Ledger's moment (2.2 s after `ledger:stage`); nor while you are down
(FIGHT's "You fell" card comes first; the pick once you are up: round 2's verifier B found it over
your body, the fall's card waiting behind it). Two level-ups at
once: the card says "1 more waiting" (`pickIntroHtml(waiting)`), and after a pick the next opens
after a 0.8 s beat of play, at a lull (never right on top of the first). It opens
`hud.panel({ id: 'levelup', pauses: true, … })`: the game is paused
(reason `panel:levelup`), three distinct cards, keys 1/2/3 pick, R rerolls once per level (three
other cards when the pool allows), a click picks. Closing it without a pick (Esc, ×) is allowed:
the pick waits with the same cards (no free reroll by closing), and a "Level up" chip in the corner
reopens it. A card (offered): `{ id, name, kind: 'skill' | 'boon' | 'ledger', rarity: 'common' |
'fine' | 'rare', text (exactly what it does), level (the level it would reach), max }`. Picking
writes a `game.mods` source `card:<id>` and, for a Ledger card, calls `game.ledger.applyCard({ id,
level })`. Weights by rarity 6 / 3 / 1; never a card held at max; never a Ledger card before the
awakening, nor one that can do nothing at the Ledger's stage (`minStage`/`maxStage`). Seeded
(`game.rng.fork('growth')`): the same seed gives the same offers. The pool (27):

| kind | cards |
|---|---|
| skill (FIGHT's flags) | Riposte, Trailing Cut (`rollSlash`), Second Wind, Closing Blow (`heavyThird`), Quick Step (2), Iron Guard (2), Bleeding Edge, Sure Footing, Dirt-Wise, Last Stand (2) |
| boon | Keen Edge (+1 light, 3), Heavy Hand (+3 heavy, 2), Deep Lungs (+20 stamina, 3), Quick Breath (regen ×1.2, 2), Thick Skin (+10 health, 3), Light Feet (walk ×1.08, 2), Fast Hands (attack speed ×1.08, 2), Lucky Eye (+5% crit, 2), Hardened (damage taken ×0.9, 2), Magpie (lootFind +1, 2), Quick Study (XP ×1.15, 2) |
| ledger | A Page Turns (fills the meter to its mark; never its time gate; stages 1–3), Steady Quill (meter +30% a level; 1–3), Clear Ink (clarity +1), Far Reading (reach +6 m), Long Sight (Foresight +150 ms, cooldown −1.5 s; stage 3+), Sharp Heart (Truth-sense threshold −0.15; stage 4) |

The skill texts quote FIGHT's numbers in `combat/kit.js` (2.4× riposte, 0.6× roll slash, 35% second
wind below a quarter, 2.6× third swing, −25% roll cost and 12% shorter, guard ×0.6, bleed 0.7/s for
3 s, last stand +35% / +50%): when FIGHT tunes one, change the card's words in `growth/data.js`.

### 9.3 Modifiers (`core/mods.js`): the one channel from growth to combat and the Ledger

`mods.set(owner, source, { add, mul, flags })`, `mods.clear(owner, source)`,
`mods.value(owner, stat, base)` = `(base + Σ add) × Π mul`, clamped by `LIMITS`;
`mods.flag(owner, name)` (levels add up), `mods.summary(owner)`, `mods.onChange(fn)`. GROWTH's
sources: `stat:<strength|agility|vitality|focus>`, `card:<id>` (add × level, mul ^ level, flags ×
level), `gear:<weapon|charm|boots>` (the worn item's mods). A source with nothing in it is cleared.
The vocabulary is `STATS` and `FLAGS` in `core/mods.js` (add new names there first):

STATS: `damage heavyDamage attackSpeed critChance hpMax staminaMax staminaRegen rollCost
rollIframes guardCost parryWindow moveSpeed damageTaken lootFind xpGain ledgerClarity ledgerReach
foresightMs truthSense`.

### 9.4 Skill flags FIGHT implements

`riposte` (a perfect parry opens a free counter-stab), `rollSlash` (a roll leaves a slash),
`secondWind` (once per fight at low health, regain health and stamina), `heavyThird` (the combo's
third swing hits much harder), `quickStep` (cheaper, quicker rolls), `ironGuard` (cheaper guard,
pushes back), `bleedingEdge` (light hits bleed), `sureFooting` (no stagger from light hits while
guarding), `dirtWise` (thrown dirt blinds half as long), `lastStand` (more damage below a quarter
health). GROWTH writes them (every flag is reachable by a card; the rare Thorn-Etched Blade gives
`bleedingEdge`, the Humstone `sureFooting`); FIGHT makes each real.

### 9.5 Gear

An item: `{ id, base, name, slot: 'weapon' | 'charm' | 'boots', rarity, icon (an items_art id),
text, mods: { add, mul, flags } }`; 13 bases, every slot in every rarity (`GEAR` in
`growth/data.js`). Odds: plain 60 / fine 32 / rare 8; each point of `lootFind` moves 14 from plain
(10 to fine, 4 to rare). Who drops: a foe 45% (any rarity), the learning goblin always (fine or
better), a chest always (fine or better), a person 80%. A drop spawns a `pickup` entity
(`data.growth.item`, no look; GROWTH draws a bobbing icon sprite) offered through `game.interact`
(priority 2, "Pick up …"). Chests: one per `world.spawns.chest[]`, drawn by
`world.addProp('chest', at)` when WORLD has it (else a plain box), "Open the chest" on E. The bag
holds 12; equipping swaps the worn piece into the bag; "Drop" throws a bag piece away. Equipping
writes `gear:<slot>`. Events: `loot:drop`, `loot:pickup`, `gear:equip`, `gear:unequip`.

`game.growth` API: `level xp xpNext points pending total stats`, `held()`, `offer()`, `pick(id)`,
`reroll()`, `spend(stat)`, `unspend(stat)`, `inventory()`, `equipped()`, `equip(itemId)`,
`unequip(slot)`, `drop(kind, at, { force })`, `open('character' | 'inventory')`, and `test` (for
tests and checks only, never a player: `xp(n)`, `give(base | kind)`, `pickUpAll()`, `core`).

## 10. The Ledger (GROWTH): the player's secret system

A hidden inner window only the player has: it keeps account of what every creature has learned
about you, and more as it grows. Its own look (`styles/ledger.css`: dark parchment, a serif hand,
ink that writes itself letter by letter, a slow shimmer, an eye-of-ink sigil, a soft quill scratch
and a heartbeat made with WebAudio), words of its own (`ledger/words.js`), never the HUD's look and
never the series' wording. Files: `ledger/gates.js` (every gate and number, tune here),
`ledger/core.js` (the rules, pure), `ledger/words.js`, `ledger/window.js` (the look),
`ledger/standin.js` (a stand-in learner, below), `ledger/index.js` (wiring).

### 10.1 Stages, earned over time

| stage | name | what it adds | its gate (all in `LEDGER`, `ledger/gates.js`) |
|---|---|---|---|
| 0 | (asleep) | nothing: no window, no sigil, no key (L does nothing) | — |
| 1 | Whispers | vague true lines ("It is watching your first swing.") | the awakening: ≥ 240 s of the player's play (across runs while it sleeps, below), in a learning foe's fight (alive, within reach and engaged or within 8 m), its model has ≥ 6 samples and one of its predictions (confidence ≥ 0.3) came true; or, when that fight ended before minute 4, at the first quiet moment after it (below) |
| 2 | Tallies | counts and the plan ("It has seen you open with a light swing 4 times. It will sidestep your first swing.") | meter 60 and ≥ 300 s after the awakening |
| 3 | Foresight | a ghost of a foe's committed move (§10.3) | meter 100, ≥ 240 s after Tallies and ≥ 8 out-adapts since Tallies (rare in a first run) |
| 4 | Truth-sense | it flickers when a person's words and heart differ (§10.4) | the hook seen (`story:deed` hook, `item:pickup` sealed-note, or `story:beat` hook/reckoning/end), meter 60, ≥ 60 s after Foresight |

**The fight that ended early** (`canAwakenLate`): if a learning foe fought you (it was seen in its
fight, as above), its model saw ≥ 6 of your actions and one of its predictions came true (a
swing at the air after it fell never counts), but its fight is over (beaten, or gone: its
snapshot says not alive) before 240 s of play, the Ledger wakes at the first QUIET moment after
240 s: no foe (or person fighting you) within 12 m, no cut-in, no card or panel open, the player on
their feet, all of it for 1.2 s of play (`awaken.quietFoe`, `awaken.quietFor`). Its own moment
("In the quiet, something opens behind your eyes … It kept account while you fought") and its
first lines tell what the model watched, in the past ("It watched your first swing."): the same
observations, only true ones (`lineFor(o, 1, clarity, { past: true })`, for any foe whose snapshot
is not alive). A foe still standing is met again and wakes it in that fight, and so is one that
got away UNBEATEN (`foe:escaped` of a learner the player never downed: the story brings it back,
§7.5): while it is away the quiet never wakes it; it wakes in the fight with the goblin that came
back (a new body, its memory kept). One let go after it was beaten (spared) is not coming back:
the quiet wakes it. Measured with the chapter bot (`tests/proto_chapter_sim.mjs`, 12 seeds) on
the merged build (round 2's goblin, which flees and gets away before minute 4 in 10 of 12 first
runs): it wakes in 12 of 12 first runs, 10 in the fight with the goblin that came back (4.50 to
4.85 minutes) and 2 in the quiet after a goblin beaten before minute 4 (4.00 and 4.06). (Before
the merge's join, the 10 woke at minute 4 in an empty clearing while the goblin was due back.)

**A moment in a fight** (round 2's verifier B): the awakening and a stage-up take your view (the
cut-in hides the HUD and the edge marks; the ink covers the screen). The fight used to run on under
them and the wake came whenever its gates opened: measured with the chapter bot, 33 in-fight wakes
(12 seeds × 3 styles), a blow winding up near you at 16 of them, and the goblin struck you, unseen,
during the moment in 10 (up to 18 of 30 health). Now, with a foe or someone fighting you within 12 m
(`moment.fightNear`), a moment waits for a LULL of the fight (the level-up pick's, §9.2: no blow
winding up or landing within 8 m of you for 0.9 s, you not mid-swing or mid-roll, no cut-in; an
ally's blows at a foe do not count, round 3: with the hunter swinging beside you the fight had no
lull at all and the wake slipped out of it), and
the fight holds its breath while it plays: time at 0.06 for 2 s of real time (`moment.hold`; written
cooperatively, as WORLD's slow motion is), the moment's ink starts to fade and its cut-in ends with
the hold, then time comes back over 0.4 s. After: 0 blows near at the wake, no blow lands while the
moment holds your view (`tests/proto_r2_verify_b.test.mjs`, on a real-time loop); every human-paced
first run still wakes (12 of 12, 4.0 to 4.9 minutes).

Play time is game time while the game runs (pauses and paused panels do not count). The hidden
meter fills only while awake (stages 1–3): `ai:outadapted` 10 + 6 × its confidence, `ai:habit` 15,
a learning foe beaten by the player 25 (once per foe), a learning foe escaped 8; Steady Quill +30% a
level. A stage-up waits until every gate is open; the meter starts over at each stage; a stage is
never skipped (`stageUp()` refuses while a gate is shut; A Page Turns fills only the meter). Each
stage-up is its own event: a short cut-in (WORLD's `ledger` shot, §6.4), its moment (ink over the
screen, the stage's name writing itself), the window opening wider with a line of its own, the
heartbeat; the window opens wider only while the game runs (never over the level-up pick or a
card that holds the game: it waits for them). L toggles the window from stage 1 on (closable: ×, L, Esc); when it has a new line and
the window is closed, a small slip pops in slot `ledger` for ~5 s (closable). The corner shows its
sigil and stage numeral (a click opens it).

**Kept**: the stage and its way toward the next are saved (`store` key `thornwood:ledger`, `{ v: 1,
stage, meter, outadapts, played?, savedAt }`: the hidden meter and the out-adapts counted since the
stage began) and survive Play again and a reload, with the goblin's memory (§12); every stage-up's
clock starts over each run. The awakening's is the exception: while it sleeps, its way toward
waking is the player's own play (`played`, seconds, saved every 5 s of play and when a run ends),
so its four minutes are the player's, not one run's. (Round 2's verifier B: a player who walks
straight up the path, no talk, ends the chapter in 1.9 to 3.5 minutes of play with the goblin
having truly learned them; with the clock started over every run such a player never met the
Ledger, in any number of runs. Kept, it wakes in their second or third run, in that run's goblin
fight or the quiet after it, never before 240 s of their play: `tests/proto_r2_verify_b.test.mjs`.)
Nothing else of GROWTH is kept. (Measured with the chapter bot: a run gives the
meter 25 to 55 of the 60 Tallies needs, and Foresight asks for 8 out-adapts; when both started over
every run, no run ever reached Tallies. Kept, Whispers wakes in run 1 and Tallies comes in run 2, at
about 6.6 to 6.8 minutes, after the goblin is beaten; Foresight only for a player who keeps
out-adapting, runs later.)

### 10.2 It only ever says true things

Every line comes from `game.ai.snapshot(foeId)` at the moment it is written, from ONE observation:
`lines()` → `{ text, obsKey, foeId, stage, at, count, plan }` (`count`/`plan` set from stage 2).
Counts in a line equal the observation's `count` then ("once", "twice", "4 times"); a plan in a
line is the observation's `plan` in words (`PLAN_WORDS`, one per PLAN code of §7.2, round 2's
five new counters included). Of a foe that no longer fights you (its snapshot not alive: beaten,
or gone) every stage speaks in the past: Whispers what it watched, Tallies what it saw and meant
to do (`PLAN_WORDS_PAST`: "It saw you open with a light swing 4 times. It meant to sidestep your
first swing."), the same count and the same plan. The window shows what a foe holds NOW: its top
observations' lines only (a line of one that has left the top goes), and a foe beaten or gone is
told in the past at once, wherever it is (`combat:down`, `foe:escaped`); the goblin that comes back
remembering you (`foe:return`) takes the place of the one that got away, so the window tells one
goblin. (Round 2's verifier B: a slower first run wakes the Ledger in the goblin's first fight; it
then got away and came back, and the window showed it twice, the one gone still in the present, and
the beaten one mixing "It is measuring the distance you like." with "It measured the distance you
liked.".) It writes on
`ai:learned` for a foe in reach, at the awakening and each stage-up, and every 2 s for foes in reach
(changed counts). Lines per foe: the top `1 + floor(ledgerClarity)` observations (base clarity 1;
Focus +0.5 a point; Clear Ink +1); clarity ≥ 2 also names sides and adds a share ("most times").
Clarity decides how much it says, never what is true. Reach: `mods 'ledgerReach'` (14 m; Focus +2 m
a point; Far Reading +6 m). `ledger:line { text, obsKey, foeId, stage }`. Tested by replaying a
fight and checking every line against the snapshot at that moment.
The page stays true, not only the lines just written (round 2's verifier A): on every action the
goblin hears and every 0.25 s, each line on the page is checked against its foe's snapshot
(`revalidate`): a plan dropped or gained, or a foe that stopped fighting you (the past tense),
writes the line again; a line whose observation is gone (what follows what changed) leaves the
page; counts stay what it saw (still true). Before, a line kept its plan until it was among the
top lines again: against a player who changes habits a dropped plan stayed on the page up to 93 s.
`test.page()` gives the window's foes and lines without the DOM.

**The stand-in** (`ledger/standin.js`): while `game.ai` is BASE's placeholder (`placeholder: true`)
the Ledger makes a small learner bound to the placeholder foe, with the same contract (§7.2
`learners()`/`snapshot()`) and the same events (`ai:predict`, `ai:learned`, `ai:outadapted`,
`ai:habit`) from the player's real `player:token`s, so the Ledger works and is checked alone. Once
FIGHT's real AI is installed it is never made.

### 10.3 Foresight is fair

Shown only at stage ≥ 3, only on FIGHT's `ai:intent` for a learner within reach, only when
`confidence >= 0.6` and `actsAt - at >= 0.15 s`, never before the event, for `mods.value('player',
'foresightMs', 350)` ms, at most 900 ms and never past `actsAt`, with a cooldown of 6 s (Long Sight
−1.5 s a level, never below 3 s). The ghost: a translucent pale-blue billboard of the foe (BASE's
`Billboard`, `fx.alpha` ≈ 0.5) where the move will take it: FIGHT's `to` (`ghostSpot` in
`ledger/index.js`), so a hop shows on the side it really hops to and a lunge where it really lands
(measured over 245 committed moves: 0.05 to 0.10 m off; the old guess put half the hops on the
wrong side and the lunges a median 2 m off). Emits `ledger:foresight { foeId, move, until }`.

### 10.4 Truth-sense never tells the intent

PEOPLE publishes, per person, only a strength: `game.people.discord(personId)` → 0..1 now, and
`person:discord { personId, strength, at }` when words are spoken whose words and heart differ (a
reply, and their first words when you open the talk: the peddler's opener and his gifts; true for
the peddler, sometimes for the bandit's truce). Nothing about WHAT differs or why. At
stage 4 the Ledger flickers (`ledger:flicker { personId, until }`, the sigil and window flicker
for 1.6 s, the heartbeat, "The Ledger flickers.") when `strength >= mods.value('player',
'truthSense', 0.5)` (Sharp Heart −0.15). In a FIRST run the first flicker can only come after
the hook (stage IV waits for it): the peddler's last words. In a LATER run with stage IV kept
(Play again, a reload), the Ledger remembers: the peddler's first words at the edge already
flicker as you open his talk (his opener and his gifts: his words and heart differ from the start;
until round 2's verifier B only a reply to something typed did), long before any hook; that is the stage
the player earned, not a leak (tested both ways in `tests/proto_polish.test.mjs` and in the
browser, `scripts/proto_polish_check.mjs`). Tests check no Ledger text, event or line names an
intent.

### 10.5 The window's API

`game.ledger`: `stage`, `meter`, `meterMax`, `lines()`, `open()` (null while asleep), `close()`,
`toggle()`, `isOpen()`, `stageUp()` (only when every gate is open), `applyCard({ id })` (GROWTH's
picks), `blockers()` (what the next stage waits for: `meter time outadapts hook`; tests and
checks, never shown), and `test` (tests and checks only, never a player: `fastForward(seconds)`
moves its play clock, `core`, `gates`, `source()`). The window is a `hud.panel({ id: 'ledger',
pauses: false })` on the right (the fight goes on); the slip and the sigil are GROWTH's own elements
in slots `ledger` and `corner`; the moment is GROWTH's own element over the canvas.

## 11. The HUD shell (`ui/hud.js`)

HTML over the canvas, Hearthlight's fonts (Pixelify Sans, Alegreya Sans) and panel look (2 px
notched frames). Slots, each filled by its owner: `fight` (top-left), `quest` (left, under it),
`banner` (top-centre), `foe` (under the banner), `toasts`, `corner` (top-right), `ledger` (right),
`person` (bottom-left), `chat` (bottom-centre), `prompt` (bottom-centre, BASE). API:

- `hud.slot(name)` → the element.
- `hud.banner({ kicker, title, sub, tone, ms })`: e.g. `{ kicker: 'Threat', title: 'Thornwood
  Goblin', sub: 'Rank D', tone: 'threat' }` (our own wording).
- `hud.toast(text, { tone, ms })`; `hud.popup(text, { at: entity | point, tone, ms, rise,
  className, group, max })` (rises from the world: damage, XP, loot, a person's words). A `group`
  holds at most `max` at once, the newest first: it keeps its place, the one before it is dimmed
  (`tw-pop-older`, 0.55) and makes way, one too many fades out as a faint ghost and takes no room.
  PEOPLE's words said aloud are group `'say'`, max 2 (class `tw-pop-say`). Pop-ups keep clear of
  the quest line, the health box, the corner, the toasts and the banner (moved down; the toasts and
  the banner since round 2's verifier B), and of the side panels that never pause (the chat, the
  Ledger window: the shortest way out that stays on the screen).
- `hud.prompt(text | null, key)` (BASE calls it from `game.interact`).
  Pop-ups keep clear of the lines at the bottom too (round 3's verifier B): the E prompt, the person
  card and any element marked `data-pop-clear` (the look hint), moving up out of the way.
- `hud.letterbox(on)` (cut-ins).
- `hud.panel({ id, title, className, pauses, closable, onClose(reason), render(body, handle) })`
  → `{ id, el, body, close(reason), setTitle }`. Every panel closes (× and Esc). `pauses: true`
  pauses the game while open, and takes the keys from a text box behind it (the chat's: the pick's
  1 2 3 typed into the chat before round 2's verifier B). `onClose` reasons: `button`, `escape`, `reset` (a restart: clean up,
  open nothing), or the owner's own (`picked`).
- `hud.card({ id, kicker, title, lines: [string | { html }], buttons: [{ label, primary,
  onClick }], className, pauses })`: title, how-to, chapter-end and pause cards.
- `hud.closePanel(id)`, `hud.closeTop()`, `hud.isOpen(id)`, `hud.panels()`, `hud.top()`.

While a chapter card (`tw-card-chapter`: the title, the end) is up, the panels that never pause
(the Ledger window, the chat) are out of sight (`hud.css`): the card has no box, and nothing may read
through its words or sit under its close button; they come back when it closes. While ANY card is
up (`hud.card`: the title, the how-to, the sealed note, the end, the pause card, "You fell") or the
level-up pick, the pop-ups (speech, damage, XP), the E prompt and the person card are out of sight
too (`hud.css`); they come back with the game.
Tones: `info threat reward xp loot dmg heal ledger warn`. No `alert()`, no `confirm()`. Esc:
closes the top panel, else opens the pause card (Resume, Play again, Settings: §18). A hidden tab pauses and
shows the pause card. Each builder styles its parts in its own sheet, scoped `tw-<owner>-…`.

## 12. What is saved

Two things, both kept by Play again and a reload (`KEYS.goblinMemory` and `KEYS.ledger` in
`core/store.js`): the Ledger's stage (GROWTH: `thornwood:ledger`,
`{ v: 1, stage, meter, outadapts, played?, savedAt }`: the stage and its way toward the next, and
while it sleeps the play it has seen, §10.1) and the goblin's memory of the player: `store.set(KEYS.goblinMemory, { v: 1, savedAt, escapes,
model })` (`core/store.js`, localStorage on this address, namespaced `thornwood:`, every access
guarded: it plays the same without storage). FIGHT writes it when the goblin flees and escapes,
reads it when the goblin spawns, and it survives "Play again" and a reload. Nothing else is a
save: no level, gear, picks, people or story carry over; the how-to shows on every fresh page.
Not a save: `KEYS.chatSettings` (PEOPLE: the player's own key and offline choice for the chat) and
`thornwood:sound` (SOUND: the volumes and mute, §18): settings, kept on this address.

## 13. People and the story (PEOPLE)

Files: `people/index.js` (the system), `people/cast.js` (who they are, looks, Claude briefs,
offline lines), `people/heart.js` (trust, fear, ceilings, decisions: pure), `people/reading.js`
(the rule-based reading of words: pure), `people/chat.js` (the road to Claude), `people/brief.js`
(the request), `people/ui.js` (the card, the chat, the chat's Claude settings), `story/index.js`
(the chapter), `styles/people.css`. Tests: `tests/proto_people.test.mjs`; browser:
`scripts/proto_people_check.mjs`.

### 13.1 The people

| id (entity id = role) | name | shown at the start | what the game holds (never shown) |
|---|---|---|---|
| `hunter` | Isolde Varrow, a hunter of the edge | Wary | trust from words capped (`wordCap`): words alone never pass Wary; deeds raise it; Friendly at 0.4 and she joins |
| `bandit` | Corvin Slate, a sell-sword by the fence | Cold | a price on the player; trust clamped at **0** (`trustCeiling`); fear; a truce he means to break unless afraid |
| `peddler` | Ambrose Tull, a travelling peddler | Friendly (his surface) | his hidden intent (in his Claude brief only); heart at -1, never moves |

`game.people`: `list()`, `get(id)`, `byRole(role)`, `nearest(pos, r)`, `mood(id)` →
`'Friendly' | 'Wary' | 'Cold' | 'Hostile'` (shown words only), `roleLine(id)`, `discord(id)` →
0..1 (§10.4), `talk(id, text)` → `Promise<{ text, source: 'claude' | 'offline' | 'stand-in' }>`,
`canTalk(id)` (not while they fight you or are down: the card shows E / Enter only then),
`open(id)`, `close()`, `notice(fact)` (the story tells it: `path`, `rats-cleared`,
`goblin-beaten`, `note-read`, `reckoning`, `end`), `settled()` → `{ peddler, bandit, hunter:
'here'|'leaving'|'fighting'|'down'|'gone', hunterWith }`, `facts()` (`draught`, `map`,
`ratsCleared`, `goblinBeaten`, `noteRead`…), `chatStatus()`, `chatApi()`, `ignoredClaims()`.
On the entity: only `data.people = { role }`. Hearts live in a closure; hidden intent and
ceilings are never on the entity, the game object, an event payload or the DOM (tested, and the
browser check reads the page's text).

### 13.2 The game decides; Claude writes words

One line of talk: (1) `readWords(text, facts)` tags it: `kindness threat gift promise insult lie`
(acted on) plus `question truce join accuse greet`; a negation close before a threat or a
promise cancels it; a threat drowns a courtesy or a vow in the same breath ("I will kill you" is
no promise); a claim the game knows is false is a `lie`. (2) `heart.hear(reading, ctx)`
moves trust and fear within the ceilings and returns the GAME's decision: `join` / `join-no` /
`attack` (hunter: threatened and insulted until her card would read Hostile, she draws on you), `truce-yes` / `truce-no` / `truce-held` / `threat-feared` / `attack` / `join-no` (bandit;
he never joins; he may pretend), `accuse` / `last-words` (peddler), `promise`. (3) The decision is
acted on (`person:join`, `person:truce`, `person:attack`), then the request is built
(`brief.js`: `RULES` + the person's brief + his secret for the peddler + where they stand in words
+ the facts + what the game decided + the last lines + the player's words). (4) The reply's words
are shown. `detectClaims(text)` reads a reply for `join truce attack friend`; one the game did not
decide is recorded in `ignoredClaims()` and nothing happens. The game also keeps the secrets:
`givesAway(text, def)` (chat.js) holds back a reply with eight words in a row from the person's
hidden truth (`secret`: the peddler's intent, the bandit's price), one of their `tells` (the
peddler admitting the goblin, the water or wanting you dead; the bandit his price) or words from
outside the world (a brief, a prompt, an AI); their own line answers instead, and
`ignoredClaims()` records `{ personId, claim: 'secret', at }` (never the words).

Deeds (`heart.deed`): `help` (her snare line cleared: +0.3), `spare` (a foe spared within 16 m
of her, or in FIGHT's `witnesses`: +0.25, twice at most), `fought-beside` (a foe beaten within
9 m of her: +0.12, three at most), `promise-kept` (+0.2) / `promise-broken` (-0.3, at the
reckoning; a promise is about what it names, her snare line or the travellers, else what she
asked for, and only about something still undone: `promiseAbout`; with nothing left, none is
held), `hurt` (the player's swing: -0.4; twice and she turns on you). The bandit's fear rises
when foes fall near him (+0.12), when the goblin is beaten (+0.3), and at threats once you have
shown strength. Each deed with a `story:deed` kind is emitted (`help spare promise-kept
promise-broken hook`): **GROWTH awards the XP** for them.

### 13.3 The chat's road to Claude

`chat.js` uses Hearthlight's `ProviderSet` (import only): `ClaudeAiProvider` through
`ClaudeRuntime` on claude.ai, `ApiKeyProvider` with the player's own key on the computer; quick
tier, schema `{ say }`. `?chat=offline` forces their own lines; `?chat=standin` asks
`window.__thornwoodStandIn({ rules, task, schema })` (→ `{ say }` or a string). A failure (any code)
gives the person's own offline line and the code; `reasonWords(code)` is Hearthlight's sentence
in this game's words. The chat header shows an amber `offline` mark while no Claude answers, and
the first reply of each run of offline answers carries one; both, and the chat's **Claude…** button,
open the game's one Settings screen at its Claude section (§18: Automatic or their own lines only,
your key, Save/Test/Forget; the key is never shown back, never judged by how it starts; Test key
shows our words, then the API's own reason, `testKey() → { ok, reason, apiReason }`; its words are
the test's (`testWords(code)`: "Your Claude API key wasn't accepted."), never the chat's "so their own
lines answered" or "check the key in Settings", since the player is there and nothing answered). The section
is `renderClaudeSettings(body, chat, { onStatus })` in `people/ui.js`, shared by the Settings
screen and, in a game without it, a `talk-claude` panel of its own. Kept in `KEYS.chatSettings`
(`{ brain, apiKey }`), a setting, not a save.

### 13.4 How they act their mood

Friendly faces you (the peddler leans in); Wary faces you; Cold turns away and steps back when you
crowd him (closer than `CROWD_RANGE`, 2.2 m: he stays within talking reach, so you can stop and
press E); Hostile fights with FIGHT's kit for people (`game.combat.arm(e, role)`, §8: readable
wind-ups, a blow every 1-1.6 s within 1.5 m, the peddler every 1.3-2 s). People walk by WORLD's
`route` (through the gate). The
person card (slot `person`, within 5.5 m, or whoever you talk to): name, role line, mood word and
a few words for it ("keeps you at arm's length"), never numbers. The hunter as ally: kind `ally`,
team `player`; follows behind and to the side; flanks the nearest foe or hostile person within
12 m of you and swings; calls out a foe's wind-up (`combat:windup`, every 3.5 s at most).

### 13.5 The chapter (`game.story`)

`beat`: `title` (title card, then the how-to: no word of the Ledger) → `edge` (quest line; the
hunter hails you and speaks of missing travellers; the peddler hails you and, at your first talk,
gives a draught and a map: `item:pickup` `draught`, `map`) → `path` (past the edge's radius: the
hunter goes to watch the path's mouth and asks you to clear her snare line; three Bramble Curs
from `game.ai.spawn('bramble', at)`, FIGHT's names) → `clearing` (the learning goblin from
`game.ai.spawn('goblin', spawns.goblin)`; on `foe:escaped` the quest says it will be back, and if
FIGHT has not brought it back (`foe:return`) within 45 s the story brings it from
`spawns.goblinReturn`; below 30% health you drink the peddler's draught, which does nothing) →
beaten (`combat:down`) or caught (`combat:spare`), it drops the **sealed note**: WORLD's prop
(`world.addProp('note')`, its glint) a stride toward you, at least 0.9 m from the body, so E reads
the note there and spares the goblin by its body (both priority 3, the nearest wins); reading it:
WORLD's hook cut-in framing the note, `item:pickup` `sealed-note`, `story:deed` `hook`, the hook card (a coin
pierced by a thorn, the peddler's mark) → `hook` (go back) → `reckoning` (inside the edge): the
peddler slips toward the south road when you come within 9 m, strikes when you get within 2 m
(his last words: `person:discord` at 1), is gone if he reaches the road; the bandit breaks a truce
(once the peddler is busy or you are hurt), attacks if unafraid, or leaves if afraid; the hunter
stays where her heart is → `end` (2.5 s after the peddler and the bandit are settled, and only
while they still are: a truce broken in that breath holds it back; `settled()` keeps `down` for
someone struck down after the body fades, so the ending is told truly in any order):
`chapter:end { ending: 'peddler-down' | 'peddler-fled' | 'fallen' }` ('fallen' only in a game
without FIGHT: with FIGHT the fall is its "You fell" card, Get up or Play again), the end
card with what each person did and the open question, **Play again** (`game.restart()`) and Stay a
while. `?skipintro` and `session > 1` skip the title and the how-to.

The Ledger's Truth-sense (§10.4) gets `person:discord` on every reply, and on their first words
when you open the talk, whose words and heart differ: the peddler (0.8, 0.9 once unmasked, 1 for his last words) and the bandit under a truce he
means to break (0.6). The Ledger decides when it may flicker (not before the chapter's end).

The chat never holds the fight's keys: typed keys are the text box's (BASE's input), a click on
the canvas gives them back, and when a foe or a hostile person engages you within 6 m, or you walk
off from the one you talk to, the talk closes ("A fight! The talk breaks off."). Words that turn someone on you (the game's
`attack`) close the talk too, and are said aloud over them.

## 14. Checks and tests

- `npm test` runs `tests/proto_*.test.mjs` with Hearthlight's. BASE: `tests/proto_base.test.mjs`
  (loop, events, input, rng, store, mods, entities, interactions, camera limits, billboard
  sheets, the build). Each builder adds its own `tests/proto_<owner>.test.mjs`.
- `node scripts/proto_check.mjs [--out DIR]`: the built game in Chromium at 1280x720 and
  1920x1080 (load, intro cards, walk, aim, camera swing limits, a swing, L/I/C panels, Esc and a
  hidden tab pause, resize, Play again, frame cost, no page error), screenshots at
  deviceScaleFactor 1. Each builder's own: `scripts/proto_world_check.mjs`,
  `proto_fight_check.mjs`, `proto_growth_check.mjs`, `proto_people_check.mjs`; the whole chapter:
  `scripts/proto_chapter_check.mjs` (§17); the people and the story played against (a misled
  Claude's leaks, the reckoning's ending in any order, the end card over the Ledger window):
  `scripts/proto_verify_b_check.mjs` (`--dist` checks another built copy); round 2's polish (the
  Ledger's late wake, Truth-sense in a later run, speech, the see-through for people, two picks,
  the edge marks): `scripts/proto_polish_check.mjs` (`--dist proto-before` plays the same scenes on
  an older build, for before-and-after screenshots) with `tests/proto_polish.test.mjs`; round 2's
  joins (§17.1): `scripts/proto_r2_merge_check.mjs` with `tests/proto_r2_merge.test.mjs`; round 2's
  verifier A (the goblin played against with real keys and the mouse, the duels per round
  window, the Ledger's page against the model, §17.2): `scripts/proto_r2_verify_a_check.mjs` with
  `tests/proto_r2_verify_a.test.mjs`. Heavy: run one at a time.
- round 2's verifier B (§17.3): `scripts/proto_r2_verify_b_check.mjs` (`--dist proto-before` plays the same
  scenes on an older build) with `tests/proto_r2_verify_b.test.mjs`. Heavy: run one at a time.
- the sound (an AudioContext spied on) and the Settings screen: `scripts/proto_sound_check.mjs`
  (§18). Heavy: run one at a time.
- round 3's joins (§17.4: feet, swings, lock-on, the Camera settings, the captured mouse, the 3D
  see-through, mark and ghost): `scripts/proto_r3_merge_check.mjs` with
  `tests/proto_r3_merge.test.mjs`. Heavy: run one at a time.
- Every browser wait is on the game's own clock (`scripts/proto_wait.mjs`: `gameWait(page, ms)`,
  `pageWait(() => page)`; time behind a pausing card counts as wall time), §6.6.
- Never copy the Instagram series (title, characters, powers, wording, drawing style).

## 15. Merging the four branches

Each builder branched from `proto/base`; `proto/merge` holds the four merged (world, fight,
growth, people, in that order) and the joins of §17. Conflicts stay small if: you edit only your
files; shared files (`main.js` HOOK POINT, `core/events.js` EVENTS block, `core/mods.js`
STATS/FLAGS blocks, this file's own sections) get additions in your own block; you keep every API
in §6–§13 (add to it, do not rename). If a seam needs a change, write it here first.

## 16. Hearthlight's IMPACT axes

Thornwood Edge is a separate game in `proto/`: it imports Hearthlight's art painters
(`characters_humanoid.js`, `characters_appearance.js`, `creatures_art.js`, later `items_art.js`)
and providers, and changes none of them. Hearthlight's builds, saves, port (41763), storage keys
and tests are untouched (its own `npm test` and `npm run build` still pass); the shared
`scripts/serve.mjs` only learned `--page` and the test game's port (41764).
The test game's bundle marks Hearthlight's modules side-effect free (`scripts/build_proto.mjs`
`hearthlightPure`, an esbuild plugin; no Hearthlight file changes), so the chat's providers no
longer drag Hearthlight's villagers' data and lines into the page (src/ in the bundle 357 KB →
137 KB; tested in `tests/proto_merge.test.mjs`).

## 17. The merged chapter (the joins)

What joining the four builders changed, in one place (each also in its own section above):

| seam | the join |
|---|---|
| the curs, then the goblin | the curs stand at the path's end, inside the clearing: a person who follows a cur walks into the goblin's sight with the curs still biting. The goblin watches while they fight you, and comes once they are down (or you come within 4 m or strike it) (§7) |
| the goblin in the real clearing | it flees to WORLD's forest edges and steers round rocks, the den and the rim; it hops and circles to the open side; it gets away at most once a run (§7.5). FIGHT's tests run in WORLD's real clearing. |
| the people in the world | they walk by `world.route` (through the gate, along the path) (§6.2, §13.4) |
| the hunter as an ally | she follows by the route, flanks and swings her hatchet (FIGHT's kit, readable wind-ups), calls out the goblin's wind-up; her blows count as yours for XP and the Ledger (§9.1) |
| hostile people | FIGHT's kit and fairness (`combat.arm`, `PERSON_KITS`); people against you can be struck, people at peace never (§8) |
| the Ledger | reads FIGHT's real model (`ai.snapshot`, `ai:*`), PEOPLE's `person:discord`; its awakening needs 240 s of play AND the goblin's fight (§10.1) |
| stats, gear, picks | reach combat only through `game.mods` (§8.1, §9.3); the level-up pick opens at a lull of the fight (§9.2) |
| cut-ins | one system: WORLD's cinema and its priorities (§6.4) |
| the note and the hook | WORLD's prop and hook shot; the note apart from the body (§13.5) |
| the chat over the canvas | never holds the fight's keys; Esc closes it while typing; it breaks off when a fight comes close (§13.5) |
| the fall | FIGHT's "You fell" card (Get up / Play again); the story does not end the chapter under it (§13.5) |
| cards | one title card (`tw-card-chapter tw-card-title`), one how-to (`tw-card-howto`, WORLD's key map), one end card (`tw-card-chapter tw-card-end`); no placeholder foe or person; no word of the Ledger before it wakes (README, how-to, pause card, key map) |
| saves | `KEYS.goblinMemory` and `KEYS.ledger` (§12) |
| pop-ups | never over the quest line, the health box or the corner (`hud.js` moves one down) |

Measured (`tests/proto_chapter_sim.mjs`: the whole chapter in Node with a bot at a person's pace:
reading, typing, looking around; FIGHT's bots fight): a first run takes 4.5 to 5.5 minutes of game
time for the bot (a person reading and exploring takes longer), gives 150 to 200 XP and 4
level-ups (level 5); the Ledger wakes (Whispers) in 12 of 12 runs: with round 2's goblin, which
gets away before minute 4 in most runs, in the fight with the goblin that came back (10 of 12, at
4.50 to 4.85 minutes), else in the quiet after a goblin beaten before minute 4 (§10.1);
Tallies (5 more minutes and the meter) and later stages never come in a first run of that length.
`tests/proto_merge.test.mjs` checks each join and two whole runs; `scripts/proto_chapter_check.mjs`
plays the chapter in the browser.

### 17.1 Round 2's joins (`proto/r2-merge`: the goblin's round and the polish round)

| seam | the join |
|---|---|
| the edge mark and the new counters | a blow names whom it is for (`attack(e, kind, { target })`, kept on its busy state); the mark asks that, so a lunge aimed where your roll will end (`circle-to-roll-side`, `meet-the-roll`, a roll's length from you) is marked like any blow at you; it still knows no plan (§8) |
| the Ledger's late wake and a goblin that flees | a goblin that got away unbeaten is still to be met: it wakes the Ledger in its return fight, never in the empty clearing while it is away; the quiet is for a fight truly over (beaten early, or spared) (§10.1) |
| the new plans in the Ledger's words | every plan has its words both ways: what it will do, and, for a foe beaten or gone, what it meant to do (`PLAN_WORDS_PAST`) (§10.2) |
| the see-through | one rule with FIGHT's numbers: nothing hides the player or the foe the player fights; a person or the ally in front thins to 0.4, a foe (or a person fighting you) only to FIGHT's 0.55 (§6.3, §8) |

`tests/proto_r2_merge.test.mjs` checks each in Node, `scripts/proto_r2_merge_check.mjs` in the
browser at both sizes. One more join, of a check: GROWTH's browser check staged a goblin with 9999
health before its wake regrew it for the player's staged 9999 (§7.6); it now grows it first.

### 17.2 Round 2's verifier A (the goblin, played against)

| what was broken | what it does now |
|---|---|
| a lunge to meet your roll aimed past its reach (a roll back: 5.5 to 6.6 m, its lunge reaches 4.85 m) or at the rim a roll slides along | it aims where the roll really ends (`slideAlong`), lunges only within `lungeReach`, closes in from farther (§7.3) |
| its brain read the live model: a press it had not seen yet (younger than 220 ms) | its brain reads `seen`, fed each action once it is its delay old (§7.3) |
| the Ledger's lower lines kept a plan the goblin had dropped (up to 93 s), and the present tense for a beaten goblin | every line on the page is checked against the snapshot on each action and every 0.25 s (§10.2) |
| `missed` counted no whiffs | whiffs from the miss chance are counted (§7.2) |

`tests/proto_r2_verify_a.test.mjs` (each test failed on `proto/r2-merge`), and in the browser
`scripts/proto_r2_verify_a_check.mjs` at both sizes.

### 17.3 Round 2's verifier B (`proto/r2-verify-b`: the whole chapter and the polish, played against)

| found | the fix |
|---|---|
| a fast player (straight up the path, no talk: 1.9 to 3.5 minutes a run) never met the Ledger, in any number of runs: minute 4 never came, and Play again started its clock over | asleep, its four minutes are the player's play across runs (`played`, kept with its stage) (§10.1, §12) |
| the awakening in the goblin's fight came mid-exchange at half the in-fight wakes, and the goblin struck you, unseen, under its cut-in and ink at 10 of 33 | a moment in a fight waits for a lull of it and the fight holds its breath while it plays (§10.1) |
| the Ledger's window told the goblin that got away and came back twice, the one gone still in the present, the beaten one in mixed tenses | a foe gone or beaten is told in the past at once; the window keeps only what a foe holds now; the one that comes back takes the place of the one that left (§10.2) |
| a later run with Truth-sense kept: the peddler's first words (his opener, his gifts) flickered nothing until you typed | opening a talk publishes the discord like a reply (§10.4, §13.5) |
| blinded by thrown dirt, the edge mark glowed through the murk at the screen's edge, pointing at the unseen foe | the mark fades with the murk (§8) |
| the peddler's hail sat under the toast of his gifts, neither readable | pop-ups keep clear of the toasts and the banner too (§11) |
| a level-up as you fell opened its pick over your body; the "You fell" card waited behind it | no pick while you are down (§9.2) |
| a level-up while typing in the chat: 1, 2, 3 typed into the chat instead of picking | a pausing panel takes the keys from a text box (§11) |

`tests/proto_r2_verify_b.test.mjs` (each test failed on `proto/r2-merge` before its fix) and
`scripts/proto_r2_verify_b_check.mjs` (both sizes).

### 17.4 Round 3's joins (`proto/r3-merge`: the 3D round, the sound round and round 2)

| seam | the join |
|---|---|
| footfalls and the 3D gait | each 3D body hears its own feet: the leading gait clip passing a planted foot (`clips.js` `PLANTS`, measured on the toes of `assets/anims.glb`, checked by a test) calls `actor.onStep`; the actors view emits `body:step`; SOUND plays yours, and the goblin's, curs' and people's quieter and placed (§18). A billboard still steps by distance |
| swings and hits | a whoosh starts at the clip's swing (`clips.js` `swingAt`: where the time-warp leaves the raised pose for the hit frame), on the game's clock; the hit is FIGHT's `combat:hit` at `hitAt` (§18) |
| the lock-on | `camera:lock` and a small click (also when the lock ends by itself: the foe falls or runs out of range) |
| the Ledger's lull and the ally | the lull (§10.1) no longer counts the hunter's blows at a foe; with her beside you the chapter's goblin fight never reached a lull, so the awakening slipped out of it (the chapter check, both sizes) |
| Settings and the camera | a Camera section (`game.rig` sensitivity and invert-Y); the Controls and the pause card list the 3D keys, O and M; Settings frees the mouse, a click takes it back (§18) |
| round 2's see-through, edge mark, Foresight ghost | unchanged code: the 3D bodies honour `fx.alpha`, the mark projects through `rig.toScreen`, the ghost is a pale 3D clone (`new Billboard(look, { shadow: false })`, §5a). Checked in the browser with the captured mouse |
| the mouse in the checks | players get the captured mouse (no `?mouselock`). Round 1's checks open with `&mouselock=0` (the free mouse, still supported); round 2's (polish, r2-merge, both verifiers), the sound check, the 3D check and this round's check use the default |

`tests/proto_r3_merge.test.mjs` (each fails on the plain merge) and `scripts/proto_r3_merge_check.mjs`
(both sizes, the captured mouse).

### 17.5 Round 3's verifier A (`proto/r3-verify-a`: the fight in 3D, played against)

Played with the captured mouse and keys at 1280x720 and 1920x1080 (`scripts/proto_r3_verify_a_check.mjs`,
stepped: the game paused for the check and stepped by hand, each step drawn into the 3D bodies and
the camera). Found and fixed (`tests/proto_r3_verify_a.test.mjs`, each fails on `proto/r3-merge`):

| what | the fix |
|---|---|
| locked on a goblin a metre away (the duel's range) the player's body hid a third of it, half closer in; its wind-up behind your head | the framing angle grows to 0.95 rad at close range (§5a.4) |
| locked on, WASD went by the camera's angle: D spiralled in toward the goblin, A out away from it, S backed off at a slant | locked on, the keys go by the line to the foe (§5a.3) |
| the goblin's hunch piled up 0.18 rad a frame wherever the mixer left the bones (its idle, a pause, hit-stop): a waiting goblin's back spun | the last frame's bend is taken off first (§5a.1) |

Measured and sound: each swing's clip passes its hit frame at the kit's `hitAt` and the blow
(`combat:hit`, guard, parry) lands in that step; the whoosh 0.03–0.07 s before it; the goblin's
every wind-up red with its sound from its start; no blow without a 0.3 s wind-up; each footfall
sound a planted 3D foot; a roll each way plays its own Dodge clip. Still weak: a locked backpedal
at the kit's 3.6 m/s is `Walking_Backwards` at its rate limit (the feet carry about 40% of the
ground: the rest slides; the pack has no backward run); a goblin pressed in under a metre still
stands partly behind the player (the player's 3D body thins only to 0.78).

### 17.6 Round 3's verifier B (`proto/r3-verify-b`: the whole chapter in 3D, played against)

| found | the fix |
|---|---|
| Test key with a refused key said "…wasn't accepted, so their own lines answered. Check the key in Settings (O), under Claude." under the Test key button, in Settings, under Claude | the test's own words (`testWords`, §13.3): "Your Claude API key wasn't accepted." and the API's reason |
| the how-to's key map (the text lines under it hidden by CSS) named neither O nor M: a first player was never told how to reach Settings or mute in play | the key map has a row for O and M (§6.5) |
| the peddler's hail, a step behind you, drawn right over "Click the game to look around with the mouse" at the bottom centre | words keep clear of the E prompt, the person card and anything marked `data-pop-clear` (the look hint), moving up from what sits low in the view (§11) |
| kind words and a misled Claude: the hunter said "All right, I will come with you now." three times and stood still (the game rightly did not let her join) | she keeps her word: a reply in which she plainly says she comes, when the game did not decide it, is never shown; her own line answers (a condition, "if you clear the curs…", still passes; the sell-sword's pretence is his) (§13.2) |

`tests/proto_r3_verify_b.test.mjs` (each test failed on `proto/r3-merge` before its fix) and
`scripts/proto_r3_verify_b_check.mjs` (both sizes). Headless Chromium draws about 5 frames a
second at most while the mouse is held (an empty page: 60 free, 5 held; this world far fewer), so
the chapter runs there take the mouse, check it, and give it back (Esc, Resume) before playing on.

## 18. Sound and the Settings screen (SOUND)

Files: `audio/engine.js` (the engine), `audio/sounds.js` (every effect's recipe), `audio/music.js`,
`audio/ambience.js`, `audio/index.js` (the system: listens to the bus, plays), `ui/settings.js`
(the Settings screen), `styles/settings.css`. Tests: `tests/proto_sound.test.mjs`,
`tests/proto_settings.test.mjs`; browser: `scripts/proto_sound_check.mjs`.

**Everything is made in code** with WebAudio, from Hearthlight's own building blocks
(`src/ui/synth.js`: `tone`, `noise`, `fm`, imported, never edited): no sound files.

**The engine** (`game.audio`, lives for the page; Play again keeps it and the music):
each voice → its gain and pan → a group (`music`, `effects`, `ambience`, `voices`) → master → the
hush → a gentle limiter (a compressor at -10 dB, ratio 6) → the speakers. `play(name, { at, gain,
pitch, variant, delay, gapKey, … })` → bool; `group(name)`, `setListener({ x, z, rx, rz })`,
`setMix(patch)`, `toggleMute()`, `mix`, `levels()`, `silence(reason, on)`, `silenced`,
`route(group)` → `{ ctx, out }` | null, `played` (the last 200 plays, for checks). Positional:
the ears are at the camera's focus (the player) turned as the camera is (its right hand is
`(-fz, fx)`, §2.1); full volume within 4 m, fading to nothing 30 m further; pan up to ±0.8.
Each sound has a shortest gap between repeats; at most 32 effects at once (a quiet extra is
dropped).

**Nothing before the first click**: no AudioContext exists until the page's first click or key
(the Start button, as a rule) calls `unlock()`; every call before it is a silent no-op. **The
hush**: any held reason fades the hush to 0 and suspends the context: `pause` while the pause card
is up (unless the Settings screen is open over it, so you hear what you set), `hidden` while the
tab is hidden. Other pausing panels (the title card, a level-up pick, the hook card) keep the
music.

**What sounds** (every one from an event, §3, or a public API; no module calls into SOUND):

| sound | from |
|---|---|
| footfalls on dirt or grass | `body:step`: a 3D body's foot touching down in its own gait (§5a.2 `PLANTS`); yours always heard, the goblin's (0.4), the curs' (0.3) and the people's (0.5) quieter and placed where they walk. A flat billboard (`?quality=low`, the models still loading) steps every 1.25 m walked (`groundAt`: the path's dirt, `layout.pathDist`, else grass) |
| light swing (3 variants), heavy wind-up and swing; every foe's and hostile person's swing | `combat:windup` + `player:token` (`combo`); the whoosh waits on the game's clock for the body's clip to start its swing (`actor.swingAt(busy)`, §5a.2), so it peaks with the blow at `hitAt`; a swing cut short (a stagger, a fall) or a feint is never heard |
| the lock-on's click (rising; falling as it lets go) | `camera:lock` (Q, the middle button, Tab) |
| hit on flesh / on a guard / parry / roll / hurt / fall | `combat:hit` (unguarded), `combat:guard`, `combat:parry`, `combat:roll`, `combat:hit` on the player, `combat:down` |
| out of stamina | a swing or roll pressed and not started, below 20% stamina |
| the goblin's wind-up (with its red glint), sidestep scuff, dirt throw, laugh, squeal | `combat:windup` (as long as the wind-up), `combat:roll`, `combat:windup` `dirt`, `combat:attack` that lands with a `plan` (a counter), `foe:flee` |
| "It remembers you" sting | `foe:seen` of a goblin that remembers, `foe:return` |
| the curs: growl, bite, yelp | `foe:seen`, `combat:attack`, `combat:hit` / `combat:down` |
| a person's murmur (their own pitch and colour) | `person:speak` (PEOPLE emits it with each speech pop-up) |
| chat send / receive | `talk:say` / `talk:reply` |
| panel open / close | `hud:open` / `hud:close` (not the level-up, hook, end or fall cards: they have their own) |
| level-up chord, card pick, reroll, loot (brighter for rarer), equip, chest | `growth:level`, `growth:pick`, `growth:offer` (`rerolled`), `loot:pickup` (`item.rarity`), `gear:equip`, `loot:drop` at a chest spot |
| the sealed note (wax crack, paper), the hook sting, the end swell | `item:pickup` `sealed-note`, then the sting; `chapter:end` |
| the Ledger's quill and heartbeat | its own (`ledger/window.js` `inkSound`), routed by `routeInkSound` through the effects group |

**Ambience by place** (`world.areaAt` of the player): the edge (crickets, a soft wind, the
lanterns' hum), the path (wind in the leaves, an owl now and then, fewer crickets), the clearing
(wind, crickets; the campfire's crackle and rumble by distance from `spawns.fire`, full within
2 m, nothing past 18 m, panned toward it). Beds crossfade over a few seconds.

**Music** (original, generated; 84 bpm, D dorian; quiet): `dusk` always (a pad over a four-chord
turn, a low root, a sparse music-box line that rests every fourth bar), `tense` while a foe is
awake within 22 m (a breathing drone, a soft heartbeat, a far glassy note), `fight` while you
fight and 5 s after the last blow (a frame drum, a rim tick, a low ostinato; the dusk layer steps
back). Fades: tense in 2 s / out 3 s, fight in 0.6 s / out 4 s.

**The Settings screen** (`game.settings`, a `hud.panel` id `settings`, pauses, closes with × / Esc
/ O): opened by the **Settings** button on the title card and on the pause card (put there by
SOUND on `hud:open`), by **O** anywhere (not while typing), and at its Claude section by the chat's
**Claude…** button and offline mark (`people/ui.js` `openSettings` → `game.settings.open('claude',
{ onStatus })`). Sections: **Sound** (master, music, effects, ambience, voices, 0–100; Mute; a
little sound on release to hear the level), **Claude** (PEOPLE's `renderClaudeSettings`; on
claude.ai it says plainly that no key is needed there, and elsewhere that the key is for playing
on your own computer with `play-thornwood.bat`), **Camera** (mouse speed and invert-Y, through the
rig's own `game.rig.settings()` / `setSensitivity(v)` / `setInvertY(on)`, kept by the rig under
`thornwood.camera`), **Controls** (the key map: `keyMap({ ledgerAwake })`: mouse look, Q or the
middle button, Tab, the wheel, O and M among the rest; no word of the Ledger before it wakes).
Opening it frees the captured mouse (every panel does, §4); after it closes a click on the game
takes the mouse again (that click is not a swing). The pause card's key lines (story `HOWTO`)
name O and M too. **M** mutes or unmutes anywhere, with a toast.
While Settings is up the panels under it step out of sight. Kept: `thornwood:sound` (`{ master,
music, effects, ambience, voices, muted }`), a setting, not a save (§12).

