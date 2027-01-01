# You are the boss (working title)

**In one line:** you are the monster at the end of the dungeon; heroes keep coming, for ever, and they learn how you fight.

## What the author asked for

- 3D, with good models. Basic, with basic songs, but really playable with its idea.
- The heroes are infinite: "they just learn and learn, and with infinite numbers".
- No forced ten nights: the player may go on without end.
- They liked: heroes who escape tell the next ones how you fight, so old tricks stop working.

Everything below is the plan made from that. Where play shows something better, do that and say so.

## The game

**You** are a huge skeleton king (a KayKit skeleton at about twice a hero's size, crowned, glowing eyes) in a throne hall.
Third-person camera, mouse and WASD. You must feel **heavy and strong**: big wind-ups, shaking ground, heroes sent flying.

**Your attacks** (start with three, five in all): a sweep (left click), a ground slam (right click), a leap (Space), then to
unlock: a breath of cold fire, and raising bone hands that hold heroes. Holding a button starts the wind-up; letting go early
**fakes** it. The fake is how you beat heroes who know you.

**The heroes** come through the doors as a party: knight (shield, holds you), barbarian (hits hard), mage (range, heals),
rogue (behind you), hooded rogue (arrows). Each has a name. The first night is two weak ones. There is no last night; more
come each time, stronger and wiser. At most about ten in the hall at once (the rest wait at the door), so it stays fast.

**What they learn** is the heart of it:
- For each attack, the town knows it from 0 to 100%. A hero who sees an attack learns a little. **One who gets out alive
  teaches it all to the town.** One who dies teaches a small part (the others heard the screams), so they always learn.
- What knowing does must be **seen**: at 30% they flinch at the right moment; at 60% they roll out of it or raise a shield; at
  90% they bait it and strike in the gap after it. Against the breath they spread out, against the leap they never stand still.
- They also learn habits (what you open with, what follows what, whom you go for): `opponent_model.js` does this.
- When a hero escapes an attack because of this, show it over them ("Knew it!") and let them shout: "He always slams after the sweep!"
- So a wounded hero running for the door is the most important thing in the hall. Chase them, and the others hit your back.

**Between nights** one screen, one click to go on:
- *What they know about you*: a bar for each attack, and who told ("Mira got away. She told them about your leap").
- Pick one of three: a new attack, a **changed** attack (longer, delayed, twice: which makes the town forget much of it), more
  health, a trap in the hall. This keeps the race going for ever: they learn, you change.

**When you fall:** who struck the last blow, what they knew, your nights and your kills, your record. "Rise again" in one click.
Achievements (about ten, for example "Nobody left alive", "Fooled three with one fake"). The run is saved between nights,
so the player can stop and go on later.

**Music:** made in code: a slow one between nights, a fighting one that grows with the size of the party.

No AI calls at all.

## Done when

- A new player gets the idea in the first minute without reading a page.
- A robot player that uses one attack only is beaten sooner and sooner; one that mixes and fakes lasts clearly longer.
  Measure both, and give the numbers.
- Night 1 is easy, about night 5 is tense, and night 30 still runs smoothly.
- It is good to look at at 1920×1080 and 1280×720 (look at the screenshots yourself).

## As built (December 2026)

Files: `src/data.js` numbers, `src/knowledge.js` what the town learns, `src/run.js` nights and cards, `src/sim.js` the rules
(no picture), `src/view.js` + `actor.js` + `hall.js` + `fx.js` the picture, `src/audio.js`, `src/ui.js`, `src/main.js`.
Build `node games/boss/build.mjs`; tests `node --test games/boss/tests/*.test.mjs`; robots `node games/boss/tools/measure.mjs`;
real clicks `tools/play.mjs`; pictures `tools/look.mjs`.

Changed from the plan, because it plays better: **a quick click is a full attack**; only a button held longer than 0.2 s and let
go before the blow is a fake (else every new player would fake by accident). After a fake the next wind-up is shorter. What
nobody saw tonight fades a little. An attack that changes often is forgotten less each time.

The author's first notes: **lock on** (T: the view and every attack follow one hero; a flick of the mouse takes the next; when
they die it moves on by itself), and **every attack has a letter key** (Q sweep, R slam, F cold fire, E bone hands; the leap
stays on Space). The mouse buttons still work. Key tags on the screen show letters only, and Space.

The author's second notes, all built: **the camera** sits higher and over the right shoulder, glides after the king, stops at
the walls, and shows the king as glass whenever a hero stands behind him; the wheel moves it nearer or further. **The lock no
longer takes the camera**: the attacks go to the locked hero, the mouse always turns the view, and the view only drifts after
someone who is about to leave the picture. X takes the next hero (the flick is gone). **The hall is more than twice as big**
(45 by 60 m). **Gold and a dungeon of your own**: every kill pays (`goldOf`), a runner pays half more, a night without escapes a
quarter more; between nights the build screen sells walls, spikes, tar, gates, bone soldiers, bone mages and skull towers
(`src/dungeon.js`: prices, where things may stand, the way around walls; `src/things.js`: how they look). Things last from
night to night and are taken back for their full price. Helpers rise again every night, and get dear quickly, so that you must
still fight. The trap cards became a gold card. Nights grow faster than before, because the hall grows too.

**The picture** (the author's third note, a list of effects). `src/surface.js`: PBR materials; a tiling noise gives relief
(normals), roughness, moss and wetness; puddles mirror the hall and throw dancing light (caustics); bodies have a rim light
(Fresnel) and light that shines a little through (a cheap subsurface scattering). `src/green.js`: ivy, grass, ferns, boulders
pushed about by noise, glowing mushrooms, glass crystals, moonbeams. `src/post.js`: the mirror (planar reflection), ambient
occlusion, fog lit by the torches, depth of field, bloom, ACES film tones, colour grading. Throne and gates have rounded edges.
Three levels in the settings (`PICTURE`): best, good, fast; "By itself" starts at best and steps down when it is slow. The build
screen has no fog, blur or mirror. `tools/speed.mjs` counts what a full hall costs, except for the graphics card.

The author's fourth notes. **Move and sell**: on the build screen a click on a thing picks it up (or drag it), the next click puts
it down for nothing; Sell (or Delete, or a right click) gives its full price back; Esc leaves it where it was. **Walking while
turning**: the camera goes exactly with the king, his place is drawn between two steps of the rules, and the view always points
where W walks, at the walls too; walking sideways, the view slowly comes round (can be turned off). **The night begins at the
throne.** **Endless gold**: a game of its own with its own save, everything free, no deeds and no records.


## Notes 5 (January 2027): telephones, speed, weird powers

The author asked for the game on telephones too. (The "computers only" rule is for Hearthlight.)

- **Fingers** (`src/touch.js`): left thumb a stick where it lands, right thumb turns the view, the attack cards are
  round buttons (tap strikes, hold and let go early fakes; a tap is measured by the finger's own clock), Lock, Next
  and Pause above. Blows turn to the closest hero near the middle of the view. The shop: tap or drag, a Turn button for
  walls. Both ways of holding the telephone; held upright the lens is wider and the hall is seen with the throne on top.
- **Speed**: every body is melted into one skinned mesh (was 9 drawings). A fourth picture, `phone`: no shadows but a
  dark spot, no fog pass, three lamps, plain stone; where telephones begin, and where a slow computer ends up. It gives up
  sharpness by itself below 50 frames. An ordinary night 15 is about 120 drawings.
- **Weird powers** (`src/weird.js` words and numbers, `sim.js` rules, `view.js` looks): 12 for heroes, and somebody
  changes now and then in the middle of the night; 12 kinds of night, told in the shop beforehand; 10 for you, another one
  every half minute. They have dice of their own: with them off (Settings) a night is exactly what it was. Heroes are up
  to 20% stronger with them on, so that runs last as long as before (`WEIRD=1 node tools/measure.mjs 12 build`).
- Checks: `tools/phone.mjs` (real finger touches, both ways of holding), `tests/weird.test.mjs`.
