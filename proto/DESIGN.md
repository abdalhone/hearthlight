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
3. Every system in `SYSTEMS` order: `ai` → `combat` → `people` → `story` → `growth` → `ledger`.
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
| `ai:intent` | FIGHT | `{ foeId, move, against, confidence, at, actsAt }` (§7.4: Foresight) |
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
| `story:beat` | PEOPLE | `{ beat, from }` |
| `story:deed` | PEOPLE | `{ kind: 'help'|'spare'|'promise-kept'|'promise-broken'|'hook', personId?, at }` |
| `item:pickup` | PEOPLE | `{ item: 'sealed-note' | … }` (story items, not gear) |
| `chapter:start` / `chapter:end` | PEOPLE | `{ chapter }` / `{ chapter, ending }` |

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

**Camera** (`render/camera.js`, feel owned by WORLD): third person, behind and above the player at
a slight side angle (`CAMERA.baseYaw` 0.2, pitch 0.52, distance 9.5), following smoothly with a
small look-ahead toward the aim; the pointer swings it toward itself, at most `SWING_MAX` (0.42
rad) from the base yaw; the wheel zooms within 6..14 m. **Never** past `SWING_MAX` and never
outside `PITCH_MIN..PITCH_MAX` (0.30..0.78): flat characters drawn for a side-front view must not
be seen edge-on or from straight above (`clampPose` enforces it; tested). `rig.setBase({ yaw,
pitch, distance })` per place. `game.cutin({ target, duration, distance, pitch, yawOffset,
letterbox })` → Promise: a short framed moment with letterbox bars (a threat first seen, a
finishing hit, the hook). `rig.shake(strength, seconds)`. `rig.groundAt(ndcX, ndcY)`,
`rig.toScreen(p, w, h)`.

## 5. Billboards and looks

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
sprite (dusk). `game.view.of(e)` → its Billboard (`topOf()` for anchors). Characters are drawn
only this way. Never the series' style (round white heads, dot eyes, stick limbs, mitten hands).

## 6. The world (WORLD)

`world/index.js` `install(game)` returns: `root` (a THREE.Group in the scene), `groundAt(x, z)`,
`collide(e)` (push a circle out of solid things, keep it in `bounds`), `lineOfSight(a, b)`,
`bounds { minX, maxX, minZ, maxZ }`, `spawns` (named `{ x, z, facing }`: `player`, `goblin`,
`rats[]`, `hunter`, `bandit`, `peddler`, `chest[]`, and the placeholders' `person`, `foe`),
`areas` (`edge`, `path`, `clearing`: `{ x, z, r, name }`), `areaAt(pos)`, `update`, `render`,
`dispose`. The village edge is around (0, 0), the forest path runs north to the clearing near
(0, 40). WORLD may add names to `spawns`/`areas`; keep these. The look: flat-shaded low-poly,
one warm key light and a soft fill, mild fog, dusk, instanced trees; 60 fps on an ordinary laptop.

## 7. The learning foe (FIGHT)

### 7.1 What the opponent model receives

FIGHT's combat emits `player:token` for every player action: `{ token, at, dist (metres to the
engaged foe), sinceWindup (seconds since that foe's last wind-up, or null), combo (1..3 for
light swings) }`. Tokens: `light heavy roll-left roll-right roll-back roll-forward guard
step-in step-out wait` (wait: nothing for 0.8 s within 3 m). The model (`ai/opponent_model.js`) is
pure, seeded and testable in Node: n-gram orders 1 and 2, openers, reaction times after its
wind-up, preferred spacing, mashing; counts decay slowly. `model.toJSON()` / `fromJSON()` (§12).

### 7.2 What the opponent model publishes (the Ledger reads this, nothing else)

`game.ai.learners()` → foe ids with a model. `game.ai.snapshot(foeId)` → a read-only copy:

```js
{
  foeId, name, alive, remembers,          // remembers: came back with a saved model
  samples,                                // tokens seen
  observations: [{                        // strongest first; only what the model really holds
    key,                                  // stable id, e.g. 'opener:light', 'after:light>light', 'roll-side:left',
                                          //   'reaction:guard', 'spacing:close', 'mash'
    kind,                                 // 'opener' | 'next' | 'roll-side' | 'reaction' | 'spacing' | 'mash' | 'guard'
    subject,                              // the token or value it is about ('light', 'left', 2.1 …)
    count, share, confidence,             // raw count, share of its kind (0..1), confidence (0..1)
    plan,                                 // the counter it uses now, a PLAN code or null
    since,                                // game time first seen
  }],
  prediction: { next, confidence, given } | null,
  counters: { [PLAN]: { active, uses, landed } },
}
```

PLAN codes (the Ledger turns them into words): `sidestep-first-swing`, `stab-recovery` (into the
recovery after a mash), `sidestep-second-swing`, `lunge-impatient` (against a patient guard),
`circle-to-roll-side`, `dirt-on-guard`, `keep-distance`, `close-in`, `punish-heavy-windup`,
`feint-bait`. FIGHT may add codes (list them here). `ai:learned` fires when an observation is new
or its count crosses 3, 5, 8, 12…

### 7.3 Brains

`e.brain = { think(view) → decision }`, called about every 0.1 s by `ai.update`. `view` is what
it may know: itself, the PLAYER AS SEEN AT LEAST 220 ms AGO (a perception delay buffer; more
when blinded or staggered), distance, line of sight, `model` (predict/confidence), `time`, its
own `rng`. A decision: `{ move {x,z}, face, action: null | 'approach' | 'circle' | 'feint' |
'lunge' | 'stab' | 'sidestep' | 'back-off' | 'dirt' | 'flee', plan, against }`. The brain never
touches the player directly: actions go through `game.combat`. Fair: a miss chance that falls as
confidence rises and never below 15%, stamina, a readable wind-up on every attack. Warm-up foes
have brains without a model.

### 7.4 Foresight (what FIGHT publishes for the Ledger's stage 3)

When a brain commits to a move BECAUSE of a prediction with `confidence >= 0.6`, FIGHT emits
`ai:intent { foeId, move, against (the predicted token), confidence, at, actsAt }` at the moment
it commits, never earlier, with `actsAt - at >= 0.15 s`. FIGHT does not draw it; the Ledger
decides (§10.3). `ai:outadapted` fires when a prediction with `confidence >= 0.5` was wrong (the
player did something else); `ai:habit` when a counted habit's share fell below half its peak.

## 8. Combat (FIGHT)

`game.combat`: `attack(e, 'light'|'heavy')`, `roll(e, dir)`, `guard(e, on)`, `damage(target,
amount, { source, kind, dir })` → dealt, `canAct(e)`, `isGuarding(e)`, `isRolling(e)`,
`isInvulnerable(e)`, `engaged()` → the foe the player fights now. FIGHT reads the player's input
(`game.input.pressed('light')`…) in its update, before integrate. The three-hit light combo with
timing, the heavy wind-up that breaks guard, the roll's invulnerable window and stamina cost, the
guard and the parry (a guard press within `parryWindow` before a hit) are FIGHT's.

### 8.1 How growth reaches combat

FIGHT reads numbers ONLY through `game.mods` (§9.3), never from `game.growth`:
`mods.value(e.id, 'damage', base)`, `'heavyDamage'`, `'attackSpeed'`, `'critChance'`, `'hpMax'`,
`'staminaMax'`, `'staminaRegen'`, `'rollCost'`, `'rollIframes'`, `'guardCost'`, `'parryWindow'`,
`'damageTaken'`; flags `mods.flag(e.id, 'riposte')` etc. (§9.4). When `mods.onChange` fires for
the player, FIGHT recomputes `hpMax`/`staminaMax` (keeping the current share). `moveSpeed` is
applied by BASE's integrate.

## 9. Growth (GROWTH): three ways to get stronger

1. **Loot**: foes and a chest or two drop gear (weapon, charm, boots), rarity `plain | fine |
   rare`, a stat or a small effect; the inventory and equipment panel (I); icons from
   `src/art/items_art.js`. Better gear feels better at once.
2. **Levels and stats**: XP → about 4 to 6 levels in the chapter; points to spend in the
   character panel (C): Strength (damage), Agility (roll, stamina, attack speed), Vitality
   (health), Focus (the Ledger's reach and clarity, the parry window).
3. **Pick 1 of 3** on every level-up (§9.2).

### 9.1 XP comes from facts

GROWTH listens and decides the amounts; nobody else hands out XP: `combat:down` of a foe (by the
player), `combat:spare`, `ai:outadapted`, `ai:habit`, `foe:escaped` (a little) and the beaten
goblin, `story:deed` (help, spare, promise-kept, hook). It emits `xp:gain` (a report, for
pop-ups) and `growth:level`.

### 9.2 The level-up pause and the 1-of-3 pick

On a level-up GROWTH opens `hud.panel({ id: 'levelup', pauses: true, … })`: the game is paused
(reason `panel:levelup`), three distinct cards, keys 1/2/3 pick, R rerolls once per level, a
click picks. Closing it without a pick (Esc, ×) is allowed (every panel closes): the pick waits
(a "Level up" chip in the corner reopens it). A card: `{ id, name, kind: 'skill' | 'boon' |
'ledger', rarity: 'common' | 'fine' | 'rare', text (says exactly what it does), level, max }`.
Picking writes a `game.mods` source `card:<id>` (stats, flags) or calls `game.ledger` (a stage-up,
a longer Foresight, a sharper Truth-sense). No duplicates offered while a card is held at max.
A pool of about 20 of our own.

### 9.3 Modifiers (`core/mods.js`): the one channel from growth to combat and the Ledger

`mods.set(owner, source, { add, mul, flags })`, `mods.clear(owner, source)`,
`mods.value(owner, stat, base)` = `(base + Σ add) × Π mul`, clamped by `LIMITS`;
`mods.flag(owner, name)` (levels add up), `mods.summary(owner)`, `mods.onChange(fn)`. Sources by
convention: `stat:strength`, `gear:weapon`, `card:riposte`, `ledger:stage`. The vocabulary is
`STATS` and `FLAGS` in `core/mods.js` (add new names there first):

STATS: `damage heavyDamage attackSpeed critChance hpMax staminaMax staminaRegen rollCost
rollIframes guardCost parryWindow moveSpeed damageTaken lootFind xpGain ledgerClarity ledgerReach
foresightMs truthSense`.

### 9.4 Skill flags FIGHT implements

`riposte` (a perfect parry opens a free counter-stab), `rollSlash` (a roll leaves a slash),
`secondWind` (once per fight at low health, regain health and stamina), `heavyThird` (the combo's
third swing hits much harder), `quickStep` (cheaper, quicker rolls), `ironGuard` (cheaper guard,
pushes back), `bleedingEdge` (light hits bleed), `sureFooting` (no stagger from light hits while
guarding), `dirtWise` (thrown dirt blinds half as long), `lastStand` (more damage below a quarter
health). GROWTH writes them; FIGHT makes each real; a test checks every flag in `FLAGS` changes
combat.

### 9.5 Gear

An item: `{ id, name, slot: 'weapon' | 'charm' | 'boots', rarity, icon (an items_art id), text,
mods: { add, mul, flags } }`. A drop spawns a `pickup` entity (`data.growth.item`) offered through
`game.interact` (priority 2). Equipping writes `gear:<slot>`.

## 10. The Ledger (GROWTH): the player's secret system

A hidden inner window only the player has: it keeps account of what every creature has learned
about you, and more as it grows. Eerie and special, in its own look (`styles/ledger.css`: dark
parchment, ink that writes itself, a slight shimmer, a soft quill or heartbeat sound), with words
of its own. Never the HUD's look, never the series' wording ("HIDDEN SYSTEM EVENT" and the like).

### 10.1 Stages

| stage | name | what it adds |
|---|---|---|
| 0 | (asleep) | nothing yet: it wakes in the chapter's first fight |
| 1 | Whispers | vague true lines ("It is watching your first swing.") |
| 2 | Tallies | counts and the foe's plan ("It has seen you open with a light swing 4 times. It will sidestep your first swing.") |
| 3 | Foresight | a faint ghost of a foe's next move, just before it acts on a strong prediction |
| 4 | Truth-sense | in talk, it flickers when a person's words and heart do not match |

Growth: a hidden meter fills on `ai:outadapted`, `ai:habit`, beating a learning foe; Ledger cards
among the level-up picks. Each stage-up is its own event: the window opens wider, a line writes
itself, a short cut-in (`game.cutin`). L toggles the window (closable); it pops open briefly by
itself when it has something new.

### 10.2 It only ever says true things

Every line comes from `game.ai.snapshot(foeId)` at the moment it is written and names its source:
`{ text, obsKey, foeId, at }`. Counts in a line equal the observation's `count` then; a plan in a
line equals the observation's `plan`. Clarity (`mods 'ledgerClarity'`, Focus) decides how much it
says, never what is true. A test replays a fight and checks every line against the snapshot.

### 10.3 Foresight is fair

Shown only at stage >= 3, only on `ai:intent` (confidence >= 0.6), for `mods.value('player',
'foresightMs', 350)` ms (at most 900), never before the event, with a cooldown (6 s, cards may
shorten it to 3 s). The ghost: a translucent billboard of the foe in the move's pose where it will
be (GROWTH draws it with `Billboard` and `fx.alpha`). Emits `ledger:foresight`.

### 10.4 Truth-sense never tells the intent

PEOPLE publishes, per person, only a strength: `game.people.discord(personId)` → 0..1 now, and
`person:discord { personId, strength, at }` when a reply is spoken whose words and heart differ
(true for the peddler, sometimes for the bandit's truce). Nothing about WHAT differs or why. At
stage 4 the Ledger flickers (`ledger:flicker`) when `strength >= mods.value('player',
'truthSense', 0.5)`. Tests check no Ledger text, event or DOM ever contains a hidden intent.

### 10.5 The window's API

`game.ledger`: `stage`, `meter`, `meterMax`, `lines()`, `open()`, `close()`, `toggle()`,
`isOpen()`, plus what GROWTH needs (`stageUp()` for a card). The window is a `hud.panel` with
`pauses: false` (the fight goes on) or GROWTH's own element in slot `ledger`.

## 11. The HUD shell (`ui/hud.js`)

HTML over the canvas, Hearthlight's fonts (Pixelify Sans, Alegreya Sans) and panel look (2 px
notched frames). Slots, each filled by its owner: `fight` (top-left), `quest` (left, under it),
`banner` (top-centre), `foe` (under the banner), `toasts`, `corner` (top-right), `ledger` (right),
`person` (bottom-left), `chat` (bottom-centre), `prompt` (bottom-centre, BASE). API:

- `hud.slot(name)` → the element.
- `hud.banner({ kicker, title, sub, tone, ms })`: e.g. `{ kicker: 'Threat', title: 'Thornwood
  Goblin', sub: 'Rank D', tone: 'threat' }` (our own wording).
- `hud.toast(text, { tone, ms })`; `hud.popup(text, { at: entity | point, tone, ms, rise })`
  (rises from the world: damage, XP, loot).
- `hud.prompt(text | null, key)` (BASE calls it from `game.interact`).
- `hud.letterbox(on)` (cut-ins).
- `hud.panel({ id, title, className, pauses, closable, onClose(reason), render(body, handle) })`
  → `{ id, el, body, close(reason), setTitle }`. Every panel closes (× and Esc). `pauses: true`
  pauses the game while open. `onClose` reasons: `button`, `escape`, `reset` (a restart: clean up,
  open nothing), or the owner's own (`picked`).
- `hud.card({ id, kicker, title, lines: [string | { html }], buttons: [{ label, primary,
  onClick }], className, pauses })`: title, how-to, chapter-end and pause cards.
- `hud.closePanel(id)`, `hud.closeTop()`, `hud.isOpen(id)`, `hud.panels()`, `hud.top()`.

Tones: `info threat reward xp loot dmg heal ledger warn`. No `alert()`, no `confirm()`. Esc:
closes the top panel, else opens the pause card (Resume, Play again). A hidden tab pauses and
shows the pause card. Each builder styles its parts in its own sheet, scoped `tw-<owner>-…`.

## 12. What is saved

Only the goblin's memory of the player: `store.set(KEYS.goblinMemory, { v: 1, savedAt, escapes,
model })` (`core/store.js`, localStorage on this address, namespaced `thornwood:`, every access
guarded: it plays the same without storage). FIGHT writes it when the goblin flees and escapes,
reads it when the goblin spawns, and it survives "Play again" and a reload. Nothing else is a
save: no level, gear, picks, people or story carry over; the how-to shows on every fresh page.
Not a save: `KEYS.chatSettings` (PEOPLE: the player's own key and offline choice for the chat).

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
promise cancels it; a claim the game knows is false is a `lie`. (2) `heart.hear(reading, ctx)`
moves trust and fear within the ceilings and returns the GAME's decision: `join` / `join-no`
(hunter), `truce-yes` / `truce-no` / `truce-held` / `threat-feared` / `attack` / `join-no` (bandit;
he never joins; he may pretend), `accuse` / `last-words` (peddler), `promise`. (3) The decision is
acted on (`person:join`, `person:truce`, `person:attack`), then the request is built
(`brief.js`: `RULES` + the person's brief + his secret for the peddler + where they stand in words
+ the facts + what the game decided + the last lines + the player's words). (4) The reply's words
are shown. `detectClaims(text)` reads a reply for `join truce attack friend`; one the game did not
decide is recorded in `ignoredClaims()` and nothing happens.

Deeds (`heart.deed`): `help` (her snare line cleared: +0.3), `spare` (a foe spared within 16 m
of her, or in FIGHT's `witnesses`: +0.25, twice at most), `fought-beside` (a foe beaten within
9 m of her: +0.12, three at most), `promise-kept` (+0.2) / `promise-broken` (-0.3, at the
reckoning), `hurt` (the player's swing: -0.4; twice and she turns on you). The bandit's fear rises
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
the first reply of each run of offline answers carries one; both open `talk-claude` (Automatic or
their own lines only, your key, Save/Test/Forget; the key is never shown). Kept in
`KEYS.chatSettings` (`{ brain, apiKey }`), a setting, not a save.

### 13.4 How they act their mood

Friendly faces you (the peddler leans in); Wary faces you; Cold turns away and steps back when you
crowd him; Hostile fights (`game.combat.attack`, a light swing every 1-1.6 s within 1.5 m). The
person card (slot `person`, within 5.5 m, or whoever you talk to): name, role line, mood word and
a few words for it ("keeps you at arm's length"), never numbers. The hunter as ally: kind `ally`,
team `player`; follows behind and to the side; flanks the nearest foe or hostile person within
12 m of you and swings; calls out a foe's wind-up (`combat:windup`, every 3.5 s at most).

### 13.5 The chapter (`game.story`)

`beat`: `title` (title card, then the how-to: no word of the Ledger) → `edge` (quest line; the
hunter hails you and speaks of missing travellers; the peddler hails you and, at your first talk,
gives a draught and a map: `item:pickup` `draught`, `map`) → `path` (past the edge's radius: the
hunter goes to watch the path's mouth and asks you to clear her snare line; three bramble rats
from `game.ai.spawn('bramble', at)`) → `clearing` (the learning goblin from
`game.ai.spawn('goblin', spawns.goblin)`; on `foe:escaped` the quest says it will be back, and if
FIGHT has not brought it back (`foe:return`) within 45 s the story spawns it again near you; below
30% health you drink the peddler's draught, which does nothing) → beaten (`combat:down`) or caught
(`combat:spare`), it drops the **sealed note**: a small mesh with a glow, offered on E (priority 3);
reading it: `item:pickup` `sealed-note`, `story:deed` `hook`, a cut-in, the hook card (a coin
pierced by a thorn, the peddler's mark) → `hook` (go back) → `reckoning` (inside the edge): the
peddler slips toward the south road when you come within 9 m, strikes when you get within 2 m
(his last words: `person:discord` at 1), is gone if he reaches the road; the bandit breaks a truce
(once the peddler is busy or you are hurt), attacks if unafraid, or leaves if afraid; the hunter
stays where her heart is → `end` (2.5 s after the peddler and the bandit are settled; or 2 s after
the player falls): `chapter:end { ending: 'peddler-down' | 'peddler-fled' | 'fallen' }`, the end
card with what each person did and the open question, **Play again** (`game.restart()`) and Stay a
while. `?skipintro` and `session > 1` skip the title and the how-to.

The Ledger's Truth-sense (§10.4) gets `person:discord` on every reply whose words and heart
differ: the peddler (0.8, 0.9 once unmasked, 1 for his last words) and the bandit under a truce he
means to break (0.6). The Ledger decides when it may flicker (not before the chapter's end).

## 14. Checks and tests

- `npm test` runs `tests/proto_*.test.mjs` with Hearthlight's. BASE: `tests/proto_base.test.mjs`
  (loop, events, input, rng, store, mods, entities, interactions, camera limits, billboard
  sheets, the build). Each builder adds its own `tests/proto_<owner>.test.mjs`.
- `node scripts/proto_check.mjs [--out DIR]`: the built game in Chromium at 1280x720 and
  1920x1080 (load, intro cards, walk, aim, camera swing limits, a swing, L/I/C panels, Esc and a
  hidden tab pause, resize, Play again, frame cost, no page error), screenshots at
  deviceScaleFactor 1. Builders add their own `scripts/proto_<owner>_check.mjs` or new sections.
- Never copy the Instagram series (title, characters, powers, wording, drawing style).

## 15. Merging the four branches

Each builder branches from `proto/base`. Conflicts stay small if: you edit only your files;
shared files (`main.js` HOOK POINT, `core/events.js` EVENTS block, `core/mods.js` STATS/FLAGS
blocks, this file's own sections) get additions in your own block; you keep every API in §6–§13
(add to it, do not rename). If a seam needs a change, write it here first.

## 16. Hearthlight's IMPACT axes

Thornwood Edge is a separate game in `proto/`: it imports Hearthlight's art painters
(`characters_humanoid.js`, `characters_appearance.js`, `creatures_art.js`, later `items_art.js`)
and providers, and changes none of them. Hearthlight's builds, saves, port (41763), storage keys
and tests are untouched (its own `npm test` and `npm run build` still pass); the shared
`scripts/serve.mjs` only learned `--page` and the test game's port (41764).
