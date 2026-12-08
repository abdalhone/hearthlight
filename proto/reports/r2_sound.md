# Round 2: sound and settings (branch `proto/r2-sound`, from `proto/merge`)

The author played Thornwood Edge and said: "there isn't any sound, and I don't have a place to put
my API key". Both are fixed: the game now has sound everywhere (all made in code), and a Settings
screen anyone can find (a button on the title card and the pause card, and the O key).

## What I built | how | proven how | result

| what | how | proven how | result |
|---|---|---|---|
| One audio engine | `proto/src/audio/engine.js`: groups music, effects, ambience, voices → master → a hush (pause, hidden tab) → a gentle limiter (compressor −10 dB, ratio 6) → speakers. Positional: ears at the camera's focus, turned with the camera; full within 4 m, fading over 30 m more, pan ±0.8. Built from Hearthlight's `src/ui/synth.js` (imported, not edited); no sound files | `tests/proto_sound.test.mjs` (a stand-in AudioContext); browser: the page's AudioContext spied on | pass |
| Nothing before the first click | no AudioContext exists until the page's first click or key (`unlock()` in a capturing pointerdown/keydown); every call before it is a no-op | browser: 0 contexts and 0 node starts before Start; exactly 1 context, made inside the click (`navigator.userActivation.isActive`), running after | pass at 720 and 1080 |
| Pause and hidden tab | the pause card holds the `pause` hush (released while Settings is open over it, so you hear what you set); `visibilitychange` holds `hidden`; any hush fades out and suspends the context | browser: Esc → hush 0, context suspended, 0 node starts in 1.2 s; Settings from the pause card → running; Esc back → hushed; Resume → running; a hidden tab → suspended, back → running | pass |
| Effects (35 recipes) | `proto/src/audio/sounds.js`; `proto/src/audio/index.js` maps bus events to them (DESIGN §18 table): footfalls on dirt or grass (`layout.pathDist`), 3 light swing variants by `player:token.combo`, heavy wind-up + swing timed to `hitAt`, flesh / guard / parry / roll / out of stamina / hurt / fall; the goblin's wind-up (as long as the wind-up, with its red glint), sidestep scuff, dirt throw, laugh on a landed counter (`combat:attack` with a `plan`), squeal on `foe:flee`, the "It remembers you" sting; the curs' growl, bite, yelp; people's murmurs (a pitch and colour each); chat send/receive; panel open/close, level-up chord, card pick, reroll, loot (brighter for rarer), equip, chest, the sealed note (wax crack, paper), the hook sting, the end swell | Node: 34 events each start their sound with the right options; every recipe starts nodes in its group. Browser: walking the path → dirt, the green → grass; three clicks → variants 1,2,3; right click → wind-up + swing; Space → roll; Space with no stamina → out of breath; a spawned goblin's wind-ups each sound at the moment of the event, its glint on; a cur growls on sight; each person's murmur in their own voice; chat send and receive; all 35 recipes start real WebAudio nodes | pass (see "still weak" for the one flaky run) |
| The Ledger's sounds through the bus | `ledger/window.js` gains `routeInkSound(fn)`; the sound system routes `inkSound` into the effects group (volume, mute, hush apply; silent before the first click) | browser: `route('effects')` is the effects group; Node: hushed → null | pass |
| Ambience by place | `proto/src/audio/ambience.js`: edge (crickets, soft wind, lantern hum), path (leaves, an owl now and then), clearing (the campfire's crackle and rumble by distance, panned) | Node: crickets at the edge, no fire from the village, fire > 0.9 at 1.5 m; browser: the edge's crickets and hum after Begin | pass |
| Music, original | `proto/src/audio/music.js`: 84 bpm, D dorian; dusk (pad over a four-chord turn, low root, a sparse music-box line resting every fourth bar), tense (a foe awake within 22 m: breathing drone, soft heartbeat, a far glassy note), fight (during a fight and 5 s after: frame drum, rim, low ostinato). Quiet; a paused game (a level-up pick) lets the drums settle | Node: layers follow `set()`, nothing scheduled while suspended; browser: notes after Begin, fight layer up in a fight, down after it | pass |
| Settings screen | `proto/src/ui/settings.js` + `proto/styles/settings.css`: a `hud.panel` id `settings` (pauses; ×, Esc, O close). Sound (5 sliders, mute), Claude (PEOPLE's own section, shared), Controls (the key map; L only once the Ledger has woken). Settings button on the title and pause cards (put there on `hud:open`); O toggles; M mutes anywhere with a toast. Kept in `thornwood:sound` | browser: buttons on both cards; O opens at Sound; music slider by keys → gain 0.700; effects slider by the mouse → gain 0.240; kept in localStorage; M → master 0 + toast, M → back + toast; the title card's Settings opens over it and Esc returns to it | pass |
| The API key, findable | the chat's Claude settings became `renderClaudeSettings(body, chat, { onStatus })` in `people/ui.js` (moved, not copied), used by the Settings screen; the chat's "Claude…" button and offline mark open the Settings screen at Claude. It says plainly that on claude.ai no key is needed (the people talk through claude.ai) and that the key is for playing on your own computer with play-thornwood.bat. No prefix check; `testKey()` now also returns `apiReason` and the section shows our words, then "The API said: …" | Node: a key of any shape is kept, never in status; a refused probe gives `apiReason`. Browser (a stand-in Claude library served by `page.route`, nothing leaves the machine): Save → "Key saved.", box empty, key nowhere on the page, kept in `thornwood:chat-settings`; Test → "… The API said: “invalid x-api-key (stand-in)”"; Forget → gone; a key of another shape → "The key answered"; the chat's Claude… button → the same screen at Claude, no second panel | pass |

## Checks

| check | result |
|---|---|
| `npm test` (Hearthlight and the test game) | 1683/1683 (a later run caught a vendor-prefixed screenshot name in this report: renamed; the test game's 154 tests pass after) |
| `npm run build` (Hearthlight, unchanged) | builds; no Hearthlight file touched |
| `npm run build:proto` | builds (1193 KB) |
| `tests/proto_sound.test.mjs` | 15/15 |
| `tests/proto_settings.test.mjs` | 8/8 |
| `scripts/proto_sound_check.mjs` (720 + 1080) | 94/94 (the final run, on the final build; earlier runs found what is fixed below) |
| `scripts/proto_check.mjs` | 58/58 (it now names the seven systems) |
| `scripts/proto_world_check.mjs` | 66/66 |
| `scripts/proto_fight_check.mjs` | 46/46 |
| `scripts/proto_growth_check.mjs` | 48/48 |
| `scripts/proto_people_check.mjs` | 74/74 |
| `scripts/proto_chapter_check.mjs` | 76/76 |
| `scripts/proto_verify_b_check.mjs` | 24/24 |

The world, fight, growth, people, chapter and verify-b checks ran on the build before the last
small commits (a `vital` flag on two sounds, gain targets set only on a change, check fixes); the
sound check and BASE's check ran again on the final build. Frame cost with sound on (world
check): the game's own JavaScript per frame avg 1.58 ms at 720, 2.08 ms at 1080 (budget 8 ms).

## Files touched outside my own

My own (new): `proto/src/audio/{engine,sounds,music,ambience,index}.js`, `proto/src/ui/settings.js`,
`proto/styles/settings.css`, `tests/proto_sound.test.mjs`, `tests/proto_settings.test.mjs`,
`scripts/proto_sound_check.mjs`, this report.

Outside, each small:

| file | change |
|---|---|
| `proto/src/main.js` | HOOK POINT: `import * as sound` and `['sound', sound]` last in `SYSTEMS` |
| `proto/src/core/events.js` | one new event, `person:speak` |
| `proto/src/people/index.js` | one line in `sayAloud`: `bus.emit('person:speak', { person: e, text })` (the speech pop-up builder: please keep it in your new pop-ups) |
| `proto/src/people/ui.js` | the chat's Claude settings body moved into the exported `renderClaudeSettings` (+ the claude.ai line, no `sk-ant` placeholder, "The API said"); `openSettings` opens `game.settings.open('claude', { onStatus })`, falling back to its own `talk-claude` panel without it |
| `proto/src/people/chat.js` | `testKey()` also returns `apiReason`; `reasonWords` points to "Settings (O), under Claude" |
| `proto/src/ledger/window.js` | `routeInkSound(fn)`; `inkSound` plays into the routed node (falls back to its own context when unrouted) |
| `proto/index.html` | the `styles/settings.css` link (the build picks sheets up by itself) |
| `tests/proto_base.test.mjs` | `SYSTEMS` now ends with `sound`; its API line |
| `scripts/proto_check.mjs` | "every system installed" names the seven systems |
| `scripts/proto_people_check.mjs`, `scripts/proto_chapter_check.mjs` | the Claude settings are the `settings` panel now |
| `proto/DESIGN.md` | §18 (new), §1, §2.5, §3, §11, §12, §13.3, §14 |
| `proto/README.md` | Settings, O, M; the key's place |

No file under `src/` (Hearthlight) was edited.

## IMPACT axes (CLAUDE.md, docs/IMPACT.md; the test game's own axes in DESIGN §16)

- Player builds: the swing variants follow the combo; growth's skills (Trailing Cut's `slash`) get
  a swing; a new weapon or kind of attack gets a sound by its `combat:windup`/`combat:attack` kind.
- Terrain and floors: footfalls by ground (path dirt, else grass); a new ground needs a line in
  `groundAt` and a recipe.
- Places: ambience per place (`PLACES` in ambience.js); a new place (the wilds) needs its row.
- Characters: each person has a voice (`VOICES`); a new person or a new foe kind needs its voice
  or its sounds in `audio/index.js`.
- States: the pause card and a hidden tab hush; other pauses keep the music; a restart keeps the
  engine and the music and re-listens to the bus.
- Devices: computer only (keyboard and mouse); O and M are menu keys, never while typing.
- Day/night and weather: the chapter is one dusk; no weather; nothing to do.
- Claude online or offline: the Settings screen's Claude section shows either; the key's test
  shows the API's own reason; claude.ai needs no key.
- Saves and permadeath: only settings are kept (`thornwood:sound`, `thornwood:chat-settings`); no
  save changed.
- Story branches: the hook sting and the end swell sound for every ending.

## Screenshots (deviceScaleFactor 1, looked at)

From `scripts/proto_sound_check.mjs`, each at 720 and 1080: `s-title` (Start and Settings on the
title card), `s-title-settings` (Settings over the title card), `s-settings-sound`,
`s-settings-controls`, `s-settings-key` (the Claude section after Save key), `s-settings-key-test` (the API's
own reason), `s-chat-claude` (from the chat's Claude… button), `s-pause` (Resume, Play again,
Settings), `s-toast-sound-on` (M's toast), `s-goblin` (the fight the wind-up sounds were checked in).

## Still weak

- Headless Chromium cannot hear: the check proves that nodes start, gains reach their levels and
  the context suspends, not how it sounds. The mix (levels, the music's loudness against the
  effects) was set by reasoning and wants a listen on a real computer.
- One run at 720 missed one goblin wind-up sound in the middle of a fight (most likely the 32-voice cap dropping it). The wind-up and the parry are now `vital` (never dropped) and the next two full runs heard every near wind-up, but the cause was not proven.
- Chromium's `AudioParam.value` getter stalls on a never-ending `setTargetAtTime`; mix changes now
  use a short linear glide (exact at its end). The music layers' readouts (`music.state.tense`,
  `fight`) still read `.value` of a `setTargetAtTime` fade, so a check reading them can lag.
- Only the player's footfalls sound (not the hunter's, the goblin's walk).
- The pause card's own key lines (story's `HOWTO`, PEOPLE's file) do not list O and M; the
  Settings button sits on the card and the Controls section lists them.
