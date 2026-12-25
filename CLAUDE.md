# Working on Hearthlight

First read the skill `.claude/skills/working-on-hearthlight/SKILL.md`: how to work here (spend
little of the author's usage, think as the player, what every AI prompt must contain, what the
screen may show, and when work is done).

Before you call any change done, walk **docs/IMPACT.md** (what a change can ripple across:
player builds, terrain and floors, places, characters, states, devices, day/night and
weather, Claude online or offline, saves and permadeath, story branches). In your commit
message or report, say which axes the change touches and what you did for each, or why an
axis does not apply. When you add a new value to an axis (a class, a floor, a place, a kind
of character), teach every system in its row about it, and keep IMPACT.md current.

Also:
- `DESIGN.md` is the contract between modules; `docs/LORE.md` is the canon. Keep both in
  step with what you build.
- The game is for computers only (the author's decision, December 2026): design, build and check
  for a computer with keyboard and mouse. Do not design for phones or check phone screens any
  more; the phone controls already in the game stay as they are unless the author asks.
- The vale keeps its tile coordinates (0..159 by 0..119): saves and missions refer to
  objects by position. The wider world lies around it (`src/world/wilds*.js`).
- No `alert()` or `confirm()`; every panel closable; Lyra lives for herself.
- Finished work always goes to `main` on GitHub: the author's `update.bat` pulls `main`, so a
  change that is not on `main` never reaches their computer. Work-in-progress branches are
  fine, but when a change is done and its checks pass, push it to `main` (and `integration`)
  in the same step, without waiting to be asked.
