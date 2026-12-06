# Brief: the 2.5D test game ("Thornwood Edge")

The author asked for a new test game: flat characters in a low-poly 3D world, enemies that learn
how you fight, and people who choose for themselves whether to be your friend. It is a TEST: one
short chapter, playable start to end in 10 to 20 minutes, on a COMPUTER ONLY (keyboard and mouse;
never design or check phones). It lives in the Hearthlight repository (abdalhone/hearthlight) as
its own small game in `proto/`, with its own build, and reuses Hearthlight's code where that is
cheaper than writing new.

Read first: `CLAUDE.md` (house rules), `docs/video_review/REVIEW.md` (what inspired it; read
sections E and F, and look at `docs/video_review/frames/`), and this brief.

## Never copy the series

The Instagram series is inspiration for IDEAS and CRAFT only. Nothing of it goes into the game:
not its title, characters (Liam, Jason, Emily), their powers ("PUNCH", ranks E-/A+ as story
beats), the student-ID hook, its narration lines, its exact interface wording (no "DANGER
DETECTED", no "HIDDEN SYSTEM EVENT", no "Follow for Episode"), and not its character drawing style
(round white heads, dot eyes, stick limbs, white mitten hands). Our characters are Hearthlight's
own pixel art, drawn by `paintHumanoid` (`src/art/characters_humanoid.js`) and the creature art
(`src/art/creatures_art.js`), shown as flat billboards. Our words, names, story and hook are new.

## The look

- A low-poly 3D world in three.js (pin an exact version that is at least a few months old, add it
  to package.json devDependencies, and BUNDLE it with esbuild; no CDN at run time): flat-shaded
  meshes, a small palette per place, one warm key light plus soft ambient, mild distance fog,
  dusk. Trees, rocks, bushes, a dirt path, a fence, two or three simple cottages at the village
  edge, a forest clearing. Procedural meshes are fine; no downloaded models.
- Characters and creatures are camera-facing billboards of Hearthlight's pixel sprites (nearest
  filtering, an outline so they read against the trees, a soft round shadow on the ground). They
  turn to show the sprite's direction (down/left/right/up) that matches their facing relative to
  the camera. Their walk, attack, hurt and fall animations are Hearthlight's frames.
- Camera: third-person, behind and above the player at a slight side angle, following smoothly;
  the player can swing it a little with the mouse, but it never orbits round so far that flat
  characters look like cards seen edge-on. Short cut-ins for big moments (a threat first seen, a
  finishing hit, the hook) with letterbox bars.
- Interface (HTML/CSS over the canvas, Hearthlight's fonts and panel look): health and stamina,
  a THREAT banner on first sight of a foe ("THREAT · Thornwood Goblin · Rank D" or our own
  wording), a "What it has learned" panel for the learning foe (below), small reward pop-ups,
  a person card when you talk to someone (name, how they seem to feel: Friendly / Wary / Cold /
  Hostile; never their hidden intent), a chapter title card and a chapter-end card with an open
  question. Every panel closable; no alert() or confirm().
- 60 fps at 1280x720 and 1920x1080 on an ordinary laptop: low-poly, few lights, instanced trees.

## Controls (computer only)

WASD move (camera-relative), mouse aims your facing, left click light attack (three-hit combo
with timing), right click heavy attack (slow wind-up, breaks guard), Space dodge-roll in the move
direction (a short window where you cannot be hit; costs stamina), Shift hold to guard (a parry if
pressed just before a hit), E talk or pick up, Enter opens the chat when someone is near, Esc
closes panels and pauses. A one-screen how-to on first start.

## The learning foe (the heart of the test)

A Thornwood goblin (our name; pick it) that LEARNS THE PLAYER, with no online AI. All local,
deterministic given a seed, testable in Node.

- **What it watches** (an opponent model, `proto/src/ai/opponent_model.js`): the player's actions
  as tokens (light, heavy, roll-left/right/back, guard, step-in, step-out, wait) with timing.
  It keeps: an n-gram predictor (orders 1 and 2) of the next action, how the player opens an
  exchange, how long after the goblin's wind-up the player rolls or guards, the spacing the player
  likes, how often the player mashes (attacks faster than the combo timing). Counts decay slowly so
  a player who changes habits is noticed.
- **What it does** (a utility brain, `proto/src/ai/goblin_brain.js`): every ~0.1 s it scores
  approach, circle, feint, lunge-stab, sidestep the predicted attack, back off, throw dirt (a short
  blind on a cooldown), and flee (when badly hurt). Prediction confidence raises the score of the
  counter to what it expects. It punishes mashing (sidestep after the second swing, stab into the
  recovery) and grows impatient against a patient, guarding player (commits to a lunge that leaves
  an opening). It is a goblin: quick, dirty, cowardly when losing; no magic, no human skills.
- **Fair**: a reaction delay of at least 220 ms (more when blinded or staggered), stamina, and a
  miss chance that falls as confidence rises but never below 15%. Every attack has a readable
  wind-up. A player who varies their attacks, or waits for its lunge, should win comfortably.
- **It shows what it learned**: the panel says, in plain words, its top one or two observations
  with counts and what it will do ("Has seen you open with a light swing 4 times: it sidesteps
  your first swing now"). New lines appear as it learns.
- **It remembers**: if it flees and escapes, its model is kept (localStorage) and it comes back
  later in the chapter knowing you ("It remembers you: you roll left").
- Warm-up foes (two or three bramble rats, or similar from creatures_art) that do NOT learn, so
  the difference is felt.

## People who choose (Claude for words, the game for decisions)

Three people at the village edge, each with their own wants, fears and limits. Names are ours
and new (not Hearthlight's cast). Suggestions, to change freely: a wary hunter, a bandit, a
smiling peddler.

- **The hunter** can become your friend, but only through things that happen: helping her,
  sparing a beaten foe in front of her, keeping your word, fighting beside her. Words alone move
  her a little, and never past "Wary". Once a friend, she follows and fights beside you (simple
  ally AI: flanks, calls out the goblin's wind-up).
- **The bandit** will never be your friend: he wants you dead (a grudge or a price on you). You
  can make him fear you, buy a truce he means to break, or fight him; his trust has a hard ceiling
  of zero, enforced by the game. He may pretend to agree.
- **The peddler** acts friendly and generous, and is not: his hidden intent is to get you killed
  in the forest (he sent the goblin after travellers). His shown mood is warm; his intent is never
  shown. The chapter's hook reveals him (below).
- **Talking**: walk up and press E (or Enter) to open a chat; type anything. Claude writes the
  reply in character through Hearthlight's providers (`src/ai/brain/providers.js`:
  ClaudeAiProvider on claude.ai through `src/platform/claude_runtime.js`, ApiKeyProvider with
  the player's key on the computer; the same Test-key and offline-mark behaviour), with the
  person's state, wants, hidden intent and limits in its brief. When no Claude answers, each
  person has their own offline lines. **Claude writes words only**: what changes (trust, fear,
  joining, a truce, an attack) is decided by the game from events and from a small rule-based
  reading of the player's words (kindness, threat, gift, promise, insult, lie), with each
  person's ceilings and hidden intent enforced. A reply that claims more (e.g. "I'll join you")
  than the game allows is not acted on.
- Relationships are visible as a mood word on the person card and in how they act (distance,
  stance, whether they turn away), never as raw numbers.

## The chapter (one short story, our own)

1. Title card. Dusk at the village edge. The three people are there; the peddler is the warmest.
   The how-to.
2. The hunter mentions travellers going missing on the forest path. The peddler offers you a
   potion and a map, cheerfully.
3. The forest clearing: warm-up foes, then the learning goblin. THREAT banner, the "What it has
   learned" panel. It may flee and come back later remembering you.
4. When it is beaten (or caught), it drops a wax-sealed note with the peddler's mark: the hook.
5. Back at the edge, the peddler reacts as his intent dictates (he tries to slip away, or strikes
   if cornered); the bandit and the hunter react to what they saw and what you did.
6. Chapter-end card with an open question of our own. A "Play again" that keeps nothing but the
   goblin's memory of you (if it fled and lived).

## Where things go

- `proto/index.html`, `proto/src/**` (world, render, camera, input, combat, ai, people, ui),
  `proto/styles/*.css`, `proto/DESIGN.md` (the contract between its modules; keep it current),
  `proto/README.md` (how to play).
- Build: `scripts/build_proto.mjs` bundles to `dist/proto/index.html` (single file, for play.bat's
  server at http://127.0.0.1:41763/dist/proto/) and `dist/proto/artifact.html` (for claude.ai).
  `npm run build:proto`. The Hearthlight build and its tests must keep passing untouched.
- Tests: `tests/proto_*.test.mjs` (node --test): the opponent model learns and decays; the goblin
  counters a fixed habit more often over time and a varied player beats it; fairness (reaction
  delay, miss floor); people's ceilings (the bandit never above zero trust whatever Claude says;
  the peddler's intent never shown); save/memory of the goblin.
- Browser checks: `scripts/proto_check.mjs` (Playwright, Chromium at 1280x720 and 1920x1080, keys
  and mouse): load, fps sample, a bot that always opens with a light swing and rolls left (the
  goblin's counter rate on that opener rises, and the panel says so), a varied bot that wins, the
  chat with a stand-in Claude and offline, the hook and the end card, no page errors. Screenshots
  in the scratchpad.

## House rules for every agent

- Commit about every 15 minutes and push your own branch (`git push -u origin <branch>`); usage
  limits can stop you at any moment. Keep `<scratch>/progress.md` (done / next); if it exists you
  are resuming: read it and `git log`, keep good work, continue.
- Commits end with exactly these two lines:
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_015cac7jTiSNGMZZXmMKCaN8
- No model identifiers or model family names in anything written to the repo (code, tests, docs,
  UI, commits). The existing default string in `src/core/settings.js` stays as it is.
- Never touch `main` or `integration`, never publish an artifact: the orchestrator does that.
- No alert()/confirm(); every panel closable; computer only.
- Look at your screenshots before calling anything done.

## Added by the author (build these now)

### The Ledger: a secret system only you have (replaces the plain "What it has learned" panel)

The player wakes into this chapter with one strange ability nobody else has, our own invention:
**the Ledger** (working name; keep it unless a better one of our own fits). It is a hidden system
only the player can see: an inner window that keeps account of what every creature has learned
about you, and more as it grows. It is the game's "secret system", presented as eerie and
special, in its own visual style (not the HUD's: for example dark parchment with ink that writes
itself, a soft heartbeat or quill sound, a slight shimmer), and with words of its own (never the
series' "HIDDEN SYSTEM EVENT" wording).

- What it shows comes from the learning goblin's real opponent model (the fight's data, never
  made up): stage by stage it says more.
- **It can be upgraded**, and its growth is the chapter's sense of wonder. Stages (names and
  numbers are ours to tune):
  1. **Whispers**: vague lines ("It is watching your first swing.").
  2. **Tallies**: counts and the foe's plan ("It has seen you open with a light swing 4 times. It
     will sidestep your first swing.").
  3. **Foresight**: just before a foe acts on a strong prediction, a faint ghost of its next move
     shows for a moment (a real combat aid, so it must stay fair: short, only on confident
     predictions, on a cooldown).
  4. **Truth-sense**: in talk, the Ledger flickers when a person's words and heart do not match. It
     never tells the hidden intent, only that something is off (the peddler starts to flicker).
- How it grows: a hidden Ledger meter that fills when you out-adapt a learning foe (it predicted
  you and you did something else), when you change a habit it had counted, and when you beat it;
  plus Ledger cards among the level-up picks (below). Each stage-up is its own little event: the
  window opens wider, a line writes itself, a short cut-in.
- Its window is closable and reopens with a key (L); it pops briefly on its own when it has
  something new.

### Three ways to get stronger

1. **Loot.** Foes and a chest or two drop gear: a weapon, a charm, boots (a few slots), each with
   a rarity (plain, fine, rare) and a stat or a small effect. An inventory and equipment panel (I).
   Better gear feels better at once. Gear art: Hearthlight's item art (`src/art/items_art.js`).
2. **Levels and stats.** XP from fights and deeds (sparing, helping, out-adapting the goblin). Each
   level gives stat points to spend in a character panel (C): Strength (damage), Agility (roll,
   stamina, attack speed), Vitality (health), Focus (the Ledger: how far and how clearly it
   reads; parry window). The chapter should give about 4 to 6 levels, so each matters.
3. **Pick 1 of 3 on every level-up.** The game pauses and shows three cards; the player picks one
   (wave-game style). A pool of about 20 skills and boons of our own, each a real change, for
   example: a riposte after a perfect parry, a roll that leaves a slash, a second wind at low
   health, a heavier third swing, faster stamina, gear-find, and Ledger cards (a stage-up, a
   longer Foresight, a sharper Truth-sense). Rarity tiers, no duplicates offered while a card
   is held at its maximum, a reroll once per level. Cards say exactly what they do.

Owner: a new GROWTH builder owns proto/src/growth/** (XP, levels, stats, the 1-of-3 picks, loot,
inventory and equipment), proto/src/ledger/** (the Ledger's stages, meter, window and events),
their panels and proto/styles/growth.css and proto/styles/ledger.css. The FIGHT builder owns the
opponent model and publishes what it learned as events/queries the Ledger reads (a contract in
proto/DESIGN.md), and applies stats, gear and picked skills in combat through hooks the base
defines. The PEOPLE builder gives the Ledger's Truth-sense a per-person "words and heart differ"
signal (true for the peddler, sometimes for the bandit's truce), never the intent itself.

Tests: XP and levels, stat effects, the picks (three distinct offers, no maxed duplicates, the
reroll), loot rarity and equip, the Ledger only ever saying true things from the model, its
stages, Foresight's fairness (short, confident only, cooldown), Truth-sense never revealing intent.

### Later, NOT now: notes only (write them into proto/NOTES.md)

The author's next ideas, to be designed and built in a later round. Record them faithfully in
proto/NOTES.md; build nothing of them now.
- **Dark deals**: make an evil bargain with someone, trading part of your health, your loyalty or
  something else you own, for strength.
- **Serving someone**: for example a powerful stranger takes you as his protector or personal
  guard and leads you toward a kingdom where he wants something.
- **The binding vow**: the deal is sealed by magic. If you harm the person you are bound to,
  every point of damage you deal him comes back to you doubled.
- **How a binding vow ends** (the author asked whether it is death, both agreeing, or a stated
  end): all three, set as terms when the vow is made: the death of either party; both agreeing
  to release it; or its stated term running out (a time, or a task done: "until we reach the
  capital"). Possibly a fourth: breaking it alone at a terrible price (for example a lasting loss
  of maximum health). To be decided with the author.

### The Ledger is earned over time (the author, after the above)

The author: the Ledger's stages "should be gained with time and not at first few seconds". So:

- **At the start the Ledger does not exist for the player**: no window, no hint, no key. Nothing
  in the first minutes of play (at least 4 minutes of real play time, and never before the
  learning goblin's fight).
- **Awakening (Whispers)** is a moment, not a menu: it happens during the learning goblin's first
  fight, only once the opponent model has truly learned something (at least 6 observations of the
  player and one prediction that came true). A short cut-in, the window writing its first line,
  the L key from then on.
- **Tallies** comes later: the hidden meter must fill by out-adapting the goblin (it predicted you,
  you did something else) several times, and at least 5 minutes of play after the awakening. In a
  normal first run this lands late in the chapter, often when the goblin comes back.
- **Foresight** is rare in a first run: only for a player who keeps out-adapting after Tallies, or
  in a later run.
- **Truth-sense** comes at the earliest at the chapter's very end, after the hook: its first
  flicker is on the peddler's last words, the payoff of the chapter. Before that, never.
- Ledger cards among the level-up picks speed the meter, but never skip a stage or its time gate,
  and are not offered before the awakening.
- The Ledger's stage is the player's own growth: **Play again keeps the Ledger's stage and the
  goblin's memory, nothing else**, so the secret system keeps growing across runs.
- All gates are tunable constants in one place. Tests and browser checks may fast-forward time
  through a test-only hook that players never see.
