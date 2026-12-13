# Round 18, step 1: the god's eye and giving power

Branch `r18/god-1`, from `main`. Not pushed to `main` or `integration`, no pull request
(the orchestrating session checks and merges).

## How to play step 1

You are not the stranger any more. You are something old that slept for a thousand years
under a ruined shrine in Whisperwood, and has just woken.

1. **New game.** A few lines fade in at the shrine. Click, or press Space or Enter, to go on;
   **Skip** ends the opening. You have no body: you look down on the land like a strategy game.
2. **Look around.** W A S D or the arrow keys pan. Holding the mouse at the edge of the screen
   pans, and so does dragging with any mouse button. The **wheel** zooms toward the mouse,
   down to the whole village on one screen. **Home** brings you back to the shrine.
3. **Click someone.** Their card shows what they are doing, their mood, where they are, their
   health, your gift and what they think of it. **F** (or Follow) keeps them in view; panning
   lets go. Click a place, or the shrine, for its card. **Esc** closes the card.
4. **Give a power.** On a grown person's card press **G**, or "Give a power". Choose one:
   Lightning, Fire, Ward or Bind (Weave), or Strength, Speed, Sight in the dark or Healing
   (body). Then choose how much: 5, 10, 25, 50 or 100%. Your power is small (30% in all), so
   the shares you cannot afford are greyed out. Children are never given power.
5. **Watch them.** They react. The faithful feel awe, Corran and Petra are afraid, the rest
   are startled, and Lyra, who has never met you, is wary. They tell someone near them. With
   Claude online, Claude writes what they think. A ring and a small rune of your power's
   colour mark them, and at night they glow.
6. **Time.** **Space** pauses, and **1 2 3** set x1, x2, x4. At about **21:00** (and again
   at **1:30**) a pack of wolves, slimes or skeletons comes out of the dark toward someone
   awake out of doors, your people first. People with a power that fights stand and use it.
   Run x4 into the night and follow them to watch.
7. **Take it back.** On their card, "Take it back": down to a smaller share, or **All**.
8. **H** opens Notices (everything the game told you), **V** opens Hearthvale today, and
   **Esc** with nothing open opens the menu (Village, the Book, Settings, Save, Quit).
   The game saves itself; **Continue** brings your god back.

**Old saves** keep playing the stranger's story exactly as before. The title's Continue says
"the stranger's story" for them, and the Prologue button shows only beside such a save.

## What the tester tried and what I fixed

One tester subagent played it hard (17 scripted sessions with real keys and mouse at
1920x1080 and 1280x720, 120-click spam at x4 at night) and did not trust my report. It found
15 things. I fixed 13, each with a test:

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | Raids came for people indoors: `map.buildingAt` takes tiles, I passed pixels | `raids.isIndoors` by tile; no spawn under a roof; the browser check's filter fixed too | `finding 1` |
| 2 | The 1:30 raid never came (nobody awake outside) | With nobody out of doors the pack prowls the village lanes; a night's raid is never lost | `finding 2` |
| 3 | Raiders with a target never left at dawn | At daylight every raider drops its prey, turns back, and is gone out of sight | `finding 3` |
| 4 | The stranger's quest notice ("The Candle in the Window") showed | The quest notice stands down in a god game | browser check |
| 5 | V and H opened panels over the opening; Esc then skipped it | Nothing opens over the opening | browser check |
| 6 | Speed did nothing for Lyra (the stat pipeline rewrites her speed); 5% was barely felt | Speed is a stat source for managed actors; 5% is now +18% | `finding 6` |
| 7 | A new gift was told to children (Pip, Tansy) | The one they tell is always grown | `finding 7` |
| 8 | A gifted person's death left the HUD and card stale | `god_take { lost }` is emitted; the view redraws | `finding 8` |
| 9 | Someone down (not dead) was refused as "dead" | Down may be given a gift; only the dead are refused | `finding 9` |
| 10 | At 1280x720 the chooser's Give button was below the card | While choosing, the card shows only the chooser | browser check |
| 12 | Toasts piled up (24 on screen) | Quick changes make one notice; the log keeps all | `finding 12` |
| 13 | A Claude call that never answers left "…" forever | 20 s limit, then their own lines | `finding 13` |
| 15 | DESIGN contradicted itself about H | Fixed (Home = shrine, H = Notices) | — |

Left as is (see "Still weak"): 11 (frame rate at the farthest zoom at night at x4,
headless) and 14 (at the farthest zoom, a click between two close people can pick the
neighbour). Settings still shows the stranger's "Your name" fields (harmless).

Before the tester, my own screenshots showed these, which I also fixed:
- The H key clashed with Notices (the shrine moved to Home).
- The Esc menu offered the stranger's Spellbook, Bag, Missions, People, Character and Home.
- The C and B keys opened the sheet and the Spellbook.
- Lyra barked "We'll go our own ways" to nobody, and the companionship and travel toasts showed.
- The mouse drag never fired, because the game's input cancelled the mouse events.
- The shrine was hidden under trees (its clearing is now cleared, in the wilds only).
- The card's text showed "null".

## Checks

| Check | Result |
|---|---|
| `npm test` | **1863/1863 pass** (1854 before this round, + 25 new in `tests/r18_god.test.mjs`; `tests/menu.test.mjs` updated) |
| `tests/r18_god.test.mjs` (new) | 25/25: the new start without a body; focus follows the eye; camera keys, edges, drag, zoom limits and zoom toward the mouse; pause and x1/x2/x4; give within the pool, never a child, one gift a person, take part or all; death returns the gift; the share scaling harm, size and how often (100% hits more than twice as hard as 10%); a real villager casting lightning on a wolf; standing to fight; healing, sight in the dark; raids; reactions offline and with a stand-in Claude (and failing, and hanging); saves (including a tampered save giving a child power or overdrawing); the mark; the 9 tester findings |
| `npm run build` | ok: `dist/index.html` 4787 KB |
| `node scripts/smoke.mjs` | PASSED. Updated: a new **god** pass (the title's New game, Skip, pan, zoom, a gift, save `mode: 'god'`) before the stranger's pass (kept: old saves continue it) |
| `node scripts/r18_god_check.mjs` (new browser check) | PASSED at 1920x1080 and 1280x720, real keys and mouse: New game, nothing over the opening, pan (D, drag, edge), zoom out and in, Space pauses, click Rowan, give Lightning 10% through the card (100% greyed), the Give button in sight, 3 for x4 and F to follow, the night's pack comes, **he casts lightning on the wolf**, take it all back, Esc closes, no quest notice, save, reload, **Continue** brings it back |
| Old checks | None needed retiring: the ones that need the stranger's body start with `game.newGame()` (no options: still the stranger's game) or Continue a stranger's save. `tests/menu.test.mjs` was updated: How to play now opens with the god's two sections, and the stranger's controls stay |

## Numbers

`node scripts/r18_god_perf.mjs`: headless Chromium at 1920x1080, software rendering (no GPU),
so these are relative numbers, not real-world ones.

| View | World step (ms, avg / p95) | Frame render (ms) | fps |
|---|---|---|---|
| x1, near (scale 4) | 1.38 / 4.6 | 1.75 | 60 |
| x4, near | 0.50 / 1.1 per step (4 a frame) | 1.82 | 56 |
| x1, farthest zoom (scale 1, whole village) | 1.65 / 8.4 | 12.45 | 48 |
| x4, farthest zoom | 0.34 / 0.6 per step | 10.23 | 47 |

The farthest zoom first cost **250 ms a frame**: the ground cache (36 chunks) was smaller
than the view (54), so the ground was rebuilt every frame. It now holds 72 chunks. The tester
measured 15 fps zoomed fully out at x4 at night (the lights), headless.

Build size: `dist/index.html` 4787 KB (main was 4781 KB: +6 KB).

## Screenshots I looked at (deviceScaleFactor 1)

All are in `screenshots/r18/`, at `1920x1080-*` and `1280x720-*`:
- **The game:**
  - `1-opening`: the first line over the shrine.
  - `2-shrine`: the shrine's stones in their clearing.
  - `3-village-far`: the whole village on one screen.
- **Giving:**
  - `4-card`: Rowan's card.
  - `5-chooser`: the eight powers and the shares, with 50% and 100% greyed.
  - `6-given`: the toast, Your people, the ring.
- **The night fight:**
  - `7-lightning-at-night`: Rowan "Fighting Wolf", the bolt and damage numbers, "Not in my village!".
  - `8-after` and `9-taken`: after the fight, then after taking it back.
- **Continue:** `10-continued`: the god back after a reload, with "The shrine remembers".

My own extra looks:
- Pip's card ("A child. You will not lay power on a child.", no give button).
- Lyra given Healing 25% ("Something old just touched me. I don't like not knowing what.", mood Wary).
- The Town Square card with who is there.
- The shrine card.
- The title card with the new line.
- The god's Esc menu.

## IMPACT axes (docs/IMPACT.md §11 walks each)

- **1. Builds:** no build of the player's own; a gift's harm goes through the Weave and `combat.damage` (armour, resistances and the doubled foes answer it), and strength rides the villager's own blow.
- **2. Terrain:** empowered people walk their own grounds. The shrine's clearing is in the wilds only. Raiders come from dry, open, roofless tiles.
- **3. Places:** the shrine is an entity north of the vale. The vale's tiles are untouched, and `r16_bosses`' fingerprint test passes. Places are clickable; travel toasts and story triggers stand down.
- **4. Characters:** only adult people can be empowered; never a child, a creature, a boss or the presence. Reactions follow faith and fear. Lyra is apart, has never met you, and walks with no one.
- **5. States:** fight instead of flee; cast from range, ward, mend, see. A gift waits through being down and returns on death.
- **6. Devices:** computer only, checked at 1920x1080 and 1280x720. No phone work; the phone controls are untouched.
- **7. Time:** the god's pace runs `worldStep` 0, 1, 2 or 4 times a frame. Raids come at 21:00 and 1:30, glows show at night, and sight in the dark works only at night.
- **8. Claude:** one call per gift or taking, with a 20 s limit and offline lines. Lyra's barks to the stranger stand down.
- **9. Saves:** `mode` and `god` are saved. Old saves continue unchanged. A save never gives power to a child or overdraws the pool. The god cannot die.
- **10. Story branches:** story scenes, missions, the tempter and boss fights stand down in a god game until later steps.

## Docs

- `docs/LORE.md` §14, the one under the Whisperwood shrine:
  - The shrine, older than the ward. It is not the ruins' shrine.
  - An old listener from before the Unlighting. It is not the Lanternwrights, not the Drift, not gravelight, and not the thing at the ruins gate.
  - It was woken by the same jolt as the old workings (§9.12).
  - How people take a gift.
  - The hunger for a body, marked hidden.
  - "How to use this book" now says the player is a god since round 18.
- `DESIGN.md` §43: the start and the presence, what stands down, the view and time, the temple, powers, the pool and rules, events, reactions, powers in use, raids, saves, old saves, and the contracts for steps 2–10.
- `docs/IMPACT.md`: a note at the top (the player is no longer a body) and §11 walking every axis.
- How to play ("You are a god", "Controls (the god)"). The title card: "Something old wakes under the shrine in Whisperwood. Give a little of it away."

## Old saves

A save from before this round has no `mode`. It continues the stranger's story untouched
(checked by the tester: a body that moves, the title says "the stranger's story"). Only a new
game is a god's.

## Still weak

- **Frame rate.** Zoomed fully out at night at x4, headless, it fell to about 15 fps (the
  tester's number, measured before the last fixes). The night lights at scale 1 are the cost.
  On a real GPU it should be better, but it is unmeasured.
- **Clicking at the farthest zoom.** A click between two close people can open the
  neighbour's card; zooming in a step fixes it.
- **The presence is still a `Player` object** (hidden and inert). Every system that stands
  down for it is listed in DESIGN §43.1; a new system that reads `game.player` as a body must
  check `game.god.active`.
- **Settings still shows "Your name" and "Companion name"** (the stranger's). They are harmless.
- **What people believe.** Being told about a gift is a spoken line and a `god_told` event,
  not yet a memory or belief in their minds (step 2: faith). Lyra's mind still holds her old
  backstory about the stranger, but she never speaks to the god in this step.
- **The raids' targets.** Raiders come for a gifted person only when they are awake out of
  doors. People who keep indoors at night (Elda at the Kettle) will not see a fight that night;
  the watch on patrol until about 22:00 is the surest to watch.
- **Commit trailer.** Commits carry this session's own `Claude-Session` link
  (`session_015cac7kSnumFaBoFM4eWwa2`, from the harness), not the `session_015cac7jTiSNGMZZXmMKCaN8` line in
  the brief, which named a different session.

## Final head

`726058a3f13ad3b4892987216c01dc2ccde3cf45` (all the work and this report's numbers; the one commit after it only writes this line).
