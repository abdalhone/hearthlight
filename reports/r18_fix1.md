# Round 18, the playtest fix round

Branch `r18/god-fix1`, from `main` (`fde5c46`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it.

The author played steps 1–7 and asked for 23 things. All 23 are in, each with a test in
`tests/r18_fix1.test.mjs` (37 tests) and the tester's findings in `tests/r18_fix1_tester.test.mjs` (18 tests) and, where it can be seen, in the browser check
(`node scripts/r18_god_check.mjs --fix1`, also part of the full run). DESIGN §51 is the contract
(it overrides §43–§50 where they differ, and those sections now point to it).

## The 23 items

| # | What the author asked | What changed | How to see it in the game | Test |
|---|---|---|---|---|
| 1 | Great ones roam their own zone; anyone can fight them; no snap-back, no free heal | `src/god/great.js`: each great one walks its widened ground (no jump; walks back in if a chase took it out); any grown person who comes in as its foe, or strikes it, starts a fight (sent or not; the old idle boss took no harm from anyone but the stranger: the Slime King "stuck" bug); several fight at once; it calms where it stands keeping its wounds (1% an hour mending out of a fight, all eight alike); Greyjaw walks home by day; the fallen rule for everyone; every striker gets the kill | Watch the Mother of Slimes in her quarry: she wanders; put anyone with a fighting gift in her ground and she fights them; walk them away and she keeps her wounds | `item 1:` ×6 (all eight roam with no jump and stay in their ground; all eight fight a villager who came alone and keep their wounds; a struck great one fights an ungifted villager; children are never its foe; slow mending; Greyjaw walks home; every striker gets the kill) |
| 2 | Roofs off when zoomed or hovered | `map.drawRoofs` + `roofView`: at zoom 4+ roofs in view fade to 0.3; the house under the mouse (or a followed person's) to 0.08 | Wheel in over the square; point at a house | `item 2:` |
| 3 | Visible villager talk | `src/god/chatter.js`: greetings when people meet; with a reason (news, kin, a house in need, the god, the work) a short exchange; news told aloud passes the gossip; one line at a time; L opens "The village talking"; close friends may have a Claude-written exchange (4 a day) | Watch the square; press L | `item 3:` |
| 4 | Danger sense; companions; not "only because given power" | `DANGER` per great one (measured) against the group's strength (0.5 × level + 0.01 × level² + gifts + relics; ×0.75 with nobody to heal or shield); they ask the strongest and dearest until strong enough (up to 8); under 0.9 of the danger, nobody goes | Give one villager a gift and send them at the Iron Shepherd: they refuse ("Not alone. Not against that.") | `item 4:` |
| 5 | Raids wake the village; stand or flee; into the centre; Send to the raid | The alarm wakes everyone; the gifted choose by nature and one line says who stands and who keeps clear; everyone else (every child too) stays up indoors; great raids march to the square first; raiders keep to the lanes and spawn on open ground (they spawned inside walls and never moved); "Send to the raid" on any grown person's card | Wait for a raid's red box (or skip to night): people wake, some stand, some hide; the bandits come into the square | `item 5:` ×2 |
| 6 | Villagers learn to dodge, get smarter | Fight experience per person and foe (wind-ups seen, what hurt them); a seen wind-up may be dodged (more with each one seen and each level) | Watch a follower fight Varek twice | `item 6:` |
| 7 | Levels for people; the god gives levels; several gifts | `src/god/prowess.js`: levels with no top from fights and great ones; "Make them stronger · N might"; "Add another gift"; "Take back …" per gift; all on the card | Open any grown person's card | `item 7:` |
| 8 | No limit on the god | Levels past five without end (pool +60, people +2 each); no pool cap | The level bar keeps showing a next level | `item 8:` |
| 9 | Drops villagers can take up | `src/god/drops.js`: a weapon, armour, a trophy, coin, a relic per great one; the one who fought it walks over and takes them; "Carries" on the card; weapons and armour go into the body; no glyph- or price-shards in a god game | Kill a great one; follow the killer | `item 9:` |
| 10 | The AI does not answer | `src/god/ask.js`: the real causes were a fixed 20 s give-up (claude.ai quick allows 25 s, your own key 90 s and it first asks which models), a "starting" claude.ai page going offline at once, and replies with words around the JSON failing `JSON.parse`; now the provider's own deadline, a 4 s wait for claude.ai, JSON from text, calls counted per day, and every answer marked "Claude answered" or "Offline rules · <why>" | Speak at the stones: the line under the answer says who answered | `item 10:` ×2 (claude.ai sample path and own-key path reach the same call; a reply in text is used; a failure is offline with its reason; nothing set is "no Claude here"; a waiting claude.ai page is waited for) |
| 11 | Miracle names from the Weave's naming | The compiler's `autoName` names it (as the Spellbook does); no name box | M at level 5 | `item 11:` |
| 12 | Bolts on anything | "A bolt from the sky": whatever is under the point (a person, a raider, a beast, a great one, a house, a tree, the ground); never a child | X, the bolt, click anything | `item 12:` |
| 13 | Lyra is just a villager | Every Lyra-only rule gone (sending, faith, prayer hours, offerings, betrayal, crowds, households, bonds, signs, her card, Weave bolts of her own, the old murder reactions that weighed deaths against the stranger) | Lyra's card reads like anyone's | `item 13:` ×2 |
| 14 | A betrayer knows why | `reasonsOf`: what they saw, fear, want, what it cost them (by name), strength; in the plan, their memory, their thought, the lie, and every Claude brief | A betrayer's thought at the stones names their reason | `item 14:` |
| 15 | The Bone Warden's gate | A hunt opens the ruins gate with a carried key, fetches it from the bandit chest once Varek's ground is safe (villagers carry items now), or forces the lock | Send a group at the Bone Warden | `item 15:` ×2 |
| 16 | No souls without the dark deal | No soul is offered or taken by followers; killed outright; old saves' souls let go | Win a hunt: no soul prompt | `item 16:` |
| 17 | Loyal followers strike a friend | Each defender weighs faith against bond: strike, refuse (said and logged), or a zealot who may strike a yielding friend down | A betrayal at the stones: the log says who would not strike | `item 17:` |
| 18 | Possession below a full vessel | Any follower; risk = (100 − vessel)% × 0.9, shown on the card; failing casts you out or breaks the body | A follower's card: "Take this body" and the risk line | `item 18:` |
| 19 | No hidden fight buff | The champion's numbers, the hunt's body and mending, gear stats, vessel health and souls' boosts are gone | Health on the card does not change when they set out | `item 19:` ×2 (no buff; measured: one ungifted villager loses, four well-gifted win) |
| 20 | Healers heal | `src/god/roles.js`: a healer or warden supports (behind the fight, never within 90 px of a foe); a healer's touch mends the most hurt; a warden wards the most pressed | Give Mira healing near a fight | `item 20:` |
| 21 | No stranger-era messages | `stranger_only.js` on every notice; no "your" birthday; Lyra's parting/letters stand down; people never "speak to you" in a god game | Play days: no birthday, letter or message to you | `item 21:` ×2 |
| 22 | No boss talk; a raid group chat | Boss talk removed (module, card, calls, save field; old saves load); "Speak to the raid" opens one chat with the raiders who are people and the villagers there; one message, each answers once, one line at a time; a raider may break, a defender take heart | Click "Speak to the raid" on the red raid box | `item 22:` ×2, `items 22 and 10:` |
| 23 | Send many against one | Anyone sent who says yes joins the hunt already out | Send five from their cards | `item 23:` |

Also fixed on the way: a hunt that meets its great one on the road and kills it there now wins
(test `tester fix: … on the road`); the old candles test no longer flakes on Wenna's verse.

## How to play

- **The great ones walk their own ground.** Each wanders its lair and turns back at its edge. Whoever goes onto that ground as its enemy, sent by you or not, it fights; a blow starts the fight. When nobody is left it stops where it is and walks on, still hurt: wounds close slowly, over days.
- **Send your people, many at once.** Open a follower's card and choose a great one under "Send against…". Send as many as you like: they go together. They weigh the danger: one weak person alone will not go, and they ask friends to come (the strongest and dearest first). For the Bone Warden they open the ruins gate (the key from the bandit chest once Varek's camp is safe, or by forcing the lock).
- **Strength is real now.** Nobody gets a hidden boost in a fight. People grow by level (every fight teaches them; a great one most of all) and by what you give them. On a card: **Make them stronger** lays a level on them for might; **Add another gift** gives a second power; **Take back** a single gift. Healers stay behind the fight and heal; ward-carriers shield the most pressed; fighters go in front. People who have seen a blow wound up before may step out of it.
- **What a great one leaves:** a weapon, armour, a trophy, coin, a relic. The one who fought it carries them home; the card shows "Carries".
- **No top.** Your level and your pool keep rising.
- **Raids:** the warning wakes the village; those carrying your power stand or get clear; raiders come into the square and then go for what they came for. **Send to the raid** from any grown person's card. **Speak to the raid** (on the red raid box, or a raider's card): one message to everyone in it; each answers once, and you see who answered (Claude or the offline rules).
- **The village talks.** People greet when they meet and tell each other news. Press **L** for "The village talking".
- **Roofs:** zoom in, or point at a house, and its roof fades.
- **The bolt** strikes whatever you point at (never a child). **Miracles** are named by the Weave.
- **Lyra** is one of the village like anyone.
- **Taking a body:** any follower's card offers "Take this body" with the risk; below a full vessel you may be thrown out or their body may break.
- **At the stones**, when someone comes to break them, your defenders weigh faith against friendship: some strike, some refuse.

## What the tester tried and what I fixed

One tester agent played the built game in Chromium (1920x1080 and 1280x720, keys and mouse), not
trusting this report. It confirmed items 1 (Varek chased a lone Garrick, calmed, kept his wounds and
mended 1% an hour; no jumps), 2, 3, 6, 7, 8 (level 500, pool 29800), 9, 11, 12, 14, 15, 16, 19, 20 (Mira
made 28 heals and never fought), 22 and 23, children protected everywhere it checked, and every panel
closing with ✕ and Esc. It found these, each now fixed with a test in `tests/r18_fix1_tester.test.mjs`:

| # | Found | Fix | Test |
|---|---|---|---|
| 1 | Lyra walked into the Mother's ground on day 1 of every game and "died" every 6 s (13 death notices, grief each time; Hobb, Bram, Wys lapsed), because `murder.die` refused her and she never stayed dead; "Lyra saw that" toasts | `murder.die` takes Lyra (and the woodcutter) as villagers in a god game; her stranger-judging deeds are silent; she never explores, patrols or guards there | `tester 1` |
| 2 | A load healed every great one, lost a raid in progress, and raised a dead Oswin (and dropped his level) | Saves keep `great` (health, place) and `raids.on` (warned of again after the load); the woodcutter made after a load gets his level and his body (`murder.restoreBody`) | `tester 2` ×2 |
| 3 | The raid warning woke nobody; the ungifted slept through; nobody saw who stood | Everyone wakes; the gifted choose; the rest keep indoors awake (`hide`); one line and a notice say who stands and who keeps clear | `tester 3`, `item 5` |
| 4 | Birthdays, "the watch is searching", "turned up safe", "a muffled cry for help", "Lyra saw that", "found dead… his time had come" after a death to a great one | All dropped in a god game (`stranger_only.js` keys and words); no "time had come" for a `boss:` death | `tester 4` |
| 5 | Tansy (15) stood inside the Mother's ground during a hunt fight | A child in a great one's ground runs out of it at once | `tester 5` |
| 6 | Danger sense let weak groups go (six at level 6–8 with half a fire gift died to the Mother) | Strength re-measured (0.5 × level + 0.01 × level² + gifts; no healer or ward ×0.75; go at 0.9 of `DANGER`); the fight table's winning group goes, the losing ones do not | `tester 6`, `item 4` |
| 7 | Full-health fighters "could find no way onto the ground" and fell back (one's spouse then died alone); my own browser check hit it too | The great ones fight at the edge of their ground: anyone who struck it lately, is near it, or supports is never "shut out" (the probe: Rowan now wins) | `tester 7` |
| 7–8 | "You can speak to it now" (no such button); "Waiting in its place" while it roams; Varek "left things where it fell"; "the family grieve" | True words; sentence case | `tester 7-9` |
| 9 | Taking a body that held one great one spoke of eight; Lyra "at her bench in the chandlery"; the HUD showed level 1 | Counted from the body's vessel; "at her work"; the HUD shows the worn person's level and experience | `tester 9` |
| 10 | The Lake's Hum never moved and lay outside its own ground | Its ground holds where it lies; it moves under its veil | `tester 10` |
| 11 | Called defenders walked back to bed; "Hess is dead" before "yielded" | Calling re-reads their day at once; the yield is told before a zealot's blow | `tester 11` |
| 12 | Card thoughts said "Offline rules" with no reason | Every offline thought says why (no Claude here, or a passing thought Claude is not asked for, or too many at once) | `tester 12` |
| 13 | At 1280x720 the talk log ran under the card; the bonds stacked over both; the raid line twice in the work panel; talk lines clipped | The talk log sits beside the card; opening the bonds closes the talk log (the card stays, as Esc expects); news said once a day; talk lines wrap | `tester 14` (news), browser check |
| 14 | "Fisherman Of Mirror Lake"; "Me says…"; "I want Strength enough…"; "a Nova of frost and storm, chain."; "”."; "You made Captain stronger"; raid chat 12 answers from 4 lines | Sentence case; one's own news in one's own words; plain miracle words; names, not titles; more lines, never repeated in a raid | `tester 14` |
| 15 | `[combat] onHurt failed … reading 'source'` | A hurt with no source is safe | `tester 15` |

Found after the tester, by my own browser check and screenshots (each fixed, with a test where
it is the game's behaviour):

| Found | Fix | Test |
|---|---|---|
| A betrayer bound for the stones was pulled off to stand against a night raid (the stones held) | Someone with a plan at the stones, or out on a hunt, takes no raid side | `check finding: a betrayer…` |
| Garrick joined a hunt during a raid but stayed "awake indoors" (the raid's entry came after the hunt's) | A hunt or the stones comes before keeping indoors | `screenshot finding: …` |
| The raid chat listed people keeping indoors as "standing" | Listed as keeping clear | `screenshot finding: …` |
| "Someone is shouting for help, over by Whisperwood!" still showed | Dropped in a god game | `tester 4` |
| A great one's card said "Roaming its ground" while it fought | "Fighting" when it is in a fight | (browser check card) |
| The check: the god's level only rises (`setLevel`), wolves caught Hess before the bones, called defenders now finish a betrayal before the "Look" click | The check sets the scene's own god level and renown, sends off the beasts by the spot (and sets Hess by the bones once more if she strays), and looks only while there is a fight | browser check |

Not changed: toasts can still cover the bottom of a panel for a few seconds (they fade); a lone
follower sent with nobody strong enough to go says "would not go alone" at once rather than after a
gathering wait (the group is gathered from who is awake and near, in one step).

## Checks

All run on the code head `1d1ae3300d2b2d8926e71403ff20bf49e35c2267` (the commits after it only
change this report and add `reports/r18_fix1.done`).

| Check | Result |
|---|---|
| `npm test` | **2106 / 2106 pass** (the round's own: `tests/r18_fix1.test.mjs` 37, `tests/r18_fix1_tester.test.mjs` 18). One earlier full run had the old Leech-spam test fail under load; it passes on its own and in the final runs (a timing flake, not touched by this round) |
| `npm run build` | ok (`dist/index.html` 5278 KB) |
| `node scripts/smoke.mjs` | **SMOKE PASSED** |
| `node scripts/r18_god_check.mjs` (full: steps 1–8 and the fix round, 1920x1080 and 1280x720, keys and mouse) | **GOD CHECK PASSED, 210 ok, 0 failed** |
| `node scripts/r18_god_check.mjs --fix1` | **PASSED, 20 ok**: the Slime King roams and fights villagers who came alone, roofs fade (zoom and hover), two villagers talk (bubbles and the L log), the raid chat (each answers once, one line at a time), a group of five sent from their cards, the healer stays back |
| Tester agent (one, did not trust this report) | 15 findings, all fixed with tests (above) |

## Numbers

### The great-one fights (no hidden buff; `node scripts/r18_fix1_fights.mjs 2`)

Each cell: wins of 2, the great one's health left. Groups: **A** one villager, no gift, level 1;
**B** one follower, lightning 100%, level 1; **C** four, one gift each at 100% (lightning, fire,
strength, lightning), level 1; **D** four at level 5, one gift each at 100% with a healer (lightning,
fire, strength, healing); **E** four at level 8, two gifts each at 100% (Rowan lightning + ward, Wys
fire + strength, Bram strength + lightning, Mira healing + ward).

| Great one | A | B | C | D | E |
|---|---|---|---|---|---|
| Varek One-Eye | 0/2 (100%) | 0/2 (93%, 81%) | 0/2 (69%, 37%) | 0/2 (72%, 74%) | **2/2** (52 s, 49 s) |
| Greyjaw | 0/2 (100%) | 0/2 (99%, 96%) | 0/2 (87%, 90%) | 2/2 (107 s, 93 s) | **2/2** (67 s, 63 s) |
| The Mother of Slimes | 0/2 (100%) | 0/2 (98%) | 0/2 (92%, 87%) | 0/2 (91%) | **2/2** (58 s, 50 s) |
| The Lake's Hum | 0/2 (100%) | 0/2 (95%, 96%) | 0/2 (78%, 26%) | 0/2 (55%, 63%) | **2/2** (43 s, 41 s) |
| The Bone Warden | 0/2 (100%) | 0/2 (94%, 99%) | 0/2 (83%, 86%) | 1/2 (0%, 78%) | **2/2** (56 s, 54 s) |
| The Hollow Stag | 0/2 (100%) | 0/2 (99%, 96%) | 0/2 (89%, 78%) | 0/2 (79%, 78%) | **2/2** (43 s, 45 s) |
| The Thundercrown | 0/2 (100%) | 0/2 (100%) | 0/2 (78%, 94%) | 0/2 (70%, 68%) | **2/2** (123 s, 125 s) |
| The Iron Shepherd | 0/2 (100%) | 0/2 (96%, 99%) | 0/2 (89%, 93%) | 0/2 (82%, 92%) | **2/2** (61 s, 59 s) |

One ungifted villager never kills a great one; a well-gifted group of four at level 8 kills each of
them. Nothing was tuned with a hidden number: only levels and gifts. Danger sense uses these
(`DANGER` 44–58; after the tester's play strength is 0.5 × level + 0.01 × level² + gifts, ×0.75 with no healer or
ward: group E is about 55 and may go against every great one, D about 31 against none).

### Claude calls per in-game day

- Measured with a stand-in provider over three in-game days with the village and five followers:
  **25 calls in 3 days** (15 the first day, when the gifts' reactions come; about 5 a day after), all
  from the budgeted minds and work; the village's small talk made 80 lines a day with **no** calls.
- Caps: the minds 6 a minute (queue 8); work 10 a day; the raid chat 1 a message, 4 a raid, **12 a
  day**; the village's Claude exchanges **4 a day**; words at the stones and dreams are the player's
  own acts, one at a time. Greetings and small talk never call Claude.

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- `1920x1080-70-slime-fights.png`: the Slime King fighting villagers who came alone, in her quarry.
- `1920x1080-71-roofs-zoomed.png`, `1280x720-71b-roof-hover.png`: roofs faded when zoomed and under the mouse.
- `1280x720-72-talk-log.png`: the talk log beside (not under) the card at 1280x720; Pip and Rowan greeting, one line at a time.
- `1280x720-73-raid-chat.png`: "The raid" chat: everyone in it listed, each answers once, the reason the offline mind answered under each line. Found the hiding listed as "standing" (fixed).
- `1920x1080-74-five-sent.png`: five sent from their cards, one hunt "Hess +4 → the Mother of Slimes". Found Garrick held indoors by the raid (fixed).
- `1920x1080-75-healer.png`: Mira with healing near the fight, staying back.
- `1920x1080-23-fight.png`: Rowan and Elda against the Mother; true edge text ("They go in when they are ready…"). Found "Roaming its ground" on the card during the fight (fixed).
- `1920x1080-26-raid-warn.png`: the raid box with "Speak to the raid"; "The village wakes · Rowan stands to meet the raid". Found "Someone is shouting for help" (fixed).

## IMPACT axes (docs/IMPACT.md §11, row "Fix round 1")

- **1. Builds:** no champion's numbers; strength is level (no top), gifts (several), carried drops; the god's level and pool have no top; roles by gift.
- **2. Terrain:** raiders never path through doors or buildings and spawn on open ground; roofs fade (no tile change); great ones walk their zone.
- **3. Places:** each great one's zone; the ruins gate opens for a hunt; raids go to the square first; no tile moved, the vale keeps its coordinates.
- **4. Characters:** anyone grown can fight a great one and get the kill; Lyra has no rule of her own and dies like anyone; children run out of a great one's ground; villagers talk, carry items, remember; never a child (no foe of a great one, raid side, level, grant, bolt, grave news, body).
- **5. States:** great ones roaming / fighting / calm with wounds; levels, experience, fight experience; raid sides; support mode; loyalty at the stones; possession's risk.
- **6. Devices:** L, the raid chat, Send to the raid, Make them stronger, Add another gift, Carries, the risk line; computer only, checked at 1920x1080 and 1280x720.
- **7. Time:** great ones mend 1% a game hour; Greyjaw walks home by day; greetings once in 6 game hours a pair; all at the god's pace.
- **8. Claude:** `ask.js` (real deadline, waiting page, JSON from text, who answered, calls per day); the raid chat and the village's exchanges budgeted; small talk is rules; boss talk gone.
- **9. Saves:** `prowess`, `drops`, `chatter`, `memory`, extra gifts, `deadKin`, the great ones' wounds and places, a raid in progress, the woodcutter's death and level saved; `bossTalk` dropped; older saves load (level 1, souls let go, gifts kept).
- **10. Story:** no souls, no bargains; betrayers' reasons; loyal defenders may strike a friend; any follower's body may be tried; nothing addressed to the stranger.

## Final head

Code head (every check above ran on it): `1d1ae3300d2b2d8926e71403ff20bf49e35c2267`. The final head is
the commit that adds this report's last version; its full sha is in `reports/r18_fix1.done`, with
"green".

## Still weak

- Danger sense is a measured rule of thumb (strength against `DANGER`), not a simulation: a group
  just over the line can still lose (the fights are close at 0.9–1.1 of the danger), and the
  measurements are two runs per cell.
- A sent person with nobody strong enough to go with them is turned down at once; there is no
  gathering wait in which friends walk over.
- Toasts can still cover the bottom of a panel for a few seconds at 1280x720.
- Lyra is a villager by her behaviour in the god game, but she is still the companion entity
  underneath (her own brain, kept to a villager's day); a deeper merge was not needed for the items.
- The god check sets up some scenes with hooks (the god's level for the ending, wolves sent off the
  warning spot, Hess set by the bones once more if she strays); the scenes themselves play out live.
- Claude was measured with a stand-in provider (no key or claude.ai here): 25 calls in three days.
