# Round 18, fix round 4: take back at the stones, seekers, Lyra never the stranger's, the god's servant

Branch `r18/god-fix4`, from `main` (`6db3102`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it. DESIGN §57 is the contract. Tests:
`tests/r18_fix4.test.mjs` (23).

The author, playing Version 30: *"I am unable to take people's power when they are near the shrine
because the take options disappear. Still hating me is very easy: remove the thing in the map that
would make them hate me and make them very rare, and it shouldn't be the job for everyone to find it;
make it so there are people who try to find out if you are bad or not. Lyra still talks about me. I
want someone I can give orders to: to kill, to do stuff, who does as I say and tells people stuff
just so I would like him."*

## How to play

- **Take power back at your stones.** When someone stands at the stones, their card shows the box
  to speak to them and also every gift button: "Take it back" (to a smaller share, or All), "Take
  back" a second gift, "Add another gift" and "Make them stronger". On a small screen, scroll the card.
- **Few warnings, and few people look for them.** Only three things in the world tell the truth
  about you: a dead priest's notes under the chapel floor, marked bones in a hollow off the Crown
  path, and a waystone past the Bone Warden. Ordinary villagers never go looking and almost never
  stumble on one.
- **The seekers.** One to three people set out to find out what you are: Sister Aveline (the
  chapel keeper), old Petra (a doubter) and Captain Rowan (he lost two men this spring).
  - They are listed under your people as "Looking into you".
  - Their card says "Trying to find out what the stones are", why they look, and what they did last
    ("Searched the chapel on day 3: found nothing").
  - They search now and then. When they find something they weigh it against what they have seen
    you do. A warning alone only makes them wary. A harm they know of decides them against you.
    Healing them or theirs, or blessing their fields, wins them over, and then they stop looking.
  - They tell only the people close to them.
  - A kind god is almost never hated (the table below).
- **Lyra** is an ordinary villager. She never talks about a stranger, never says "little lamp",
  never speaks as anyone's travelling companion. If she has met you at all, you are "the voice at
  the stones" to her.
- **Your servant.** Open the card of a grown follower who loves you (faith 70 or more) and press
  **Make them my servant**. They accept gladly.
  - You can have one servant at a time. Never a child, and never Lyra, who lives for herself.
    **Release** frees them.
  - They hear you anywhere: type in the box on their card, or use the buttons:
    - **Spread my word** (or type "go and tell people about me"): they go round the village and
      talk to five people about you. Faith rises by each listener's nature. Someone who knows a harm
      you did calls them a liar. Press L to read the conversations.
    - **Bring…** then click a grown person (or type "bring Bram to my stones"): they ask the person
      up to your stones. The person decides as they would for your call. If they agree, they walk
      up together and wait for your words.
    - **Kill…** then click a grown person (or type "kill Corran"): they go and attack. The victim
      fights back or runs for the watch, and friends, kin and the watch may come to help.
    - If the victim dies, the village answers. Whoever saw it cries murder, the body is mourned, the
      bell rings, and the watch hunts your servant. The servant is held, or killed if they will not
      be taken, and the Moot tries them at ten the next morning. Found guilty of a killing, they hang.
    - People blame you only if they know whose servant it was (your servant told them about you, or
      said so at the trial) and know of the deed.
    - **Praise** (or "well done") makes them happy. Silence after a deed makes them wonder if they
      failed you.
  - Words that forbid ("don't kill Corran") or ask ("is Corran dead?") give no order. An order that
    names a child is refused, all of it.
  - The order in hand, its progress and the last orders are on their card, and in notices.
  - With Claude online, Claude words their replies. It never decides an order the game did not offer.

## What changed

1. **The take buttons at the stones.** The card of someone at the stones gets the class `talking`,
   and `god.css` hid `.god-take` under it. Now that rule hides only the facts and the thought. A test
   reads the CSS; the browser check takes back a gift from Rowan at the stones.
2. **Warnings** (`warnings.js`, `seekers.js`): three hidden in the world, the other four are old
   tales (never placed, never found). No errands for ordinary people. A passer-by's chance to stumble
   on one is about one day in a hundred spent beside it. The seekers choose, search, weigh and tell
   only their close ones; a find is no longer village news; step 10's warning talk goes only from
   the finder to someone close. Someone who knows enough harm (wrongs of weight 3) believes the
   warnings without reading them, so a cruel god's stones still burn.
3. **Lyra** (`stranger_only.js`): every way she speaks or remembers is gated by the game mode: her
   bubbles and barks, thoughts, diary, memory, chat, epitaph, her own Claude calls and the god's calls
   about her (prompts scrubbed sentence by sentence, with a note on the world she lives in; a reply
   that names the stranger is thrown away). Her soul's memories of the long sleep are let go when the
   god game begins. Her composed diary says "I", not "we".
4. **The servant** (`servant.js`, card in `view13.js`): the orders above; the murder system has a new
   `onKill` hook so a servant's killing is followed by the servant's rules (witnesses, alarm, posse,
   arrest, trial, the rope) and never makes the stranger wanted; the step-10 topic `praise`; calls
   take a new `how` ('servant'). A servant never betrays, never plots, never turns.
5. Smaller: the dead leave "Asked of you"; anyone who lives in the vale is a person to the murder
   system in the god game (so Nell or the woodcutter can be a victim; never a child).

## The numbers

`node scripts/r18_fix4_regard_sim.mjs 20 3 --md` (3 seeds each; nothing forced: warnings are found
only as the game finds them). Before = the same script on `main` (`6db3102`).

Before:

| God | Day | Faith (mean) | Hostile | Refused | Plotters | Burning | Warnings found | People who know one | Wary (fear 20+) | Seekers |
|---|---|---|---|---|---|---|---|---|---|---|
| kind | 10 | 98.3 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 16 | 0.3 | 0 |
| kind | 20 | 99.7 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 16 | 0 | 0 |
| idle | 10 | 51 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 18.3 | 13 | 0 |
| idle | 20 | 42.3 | 0 of 18.3 | 0 | 0 | 0/3 | 5 | 18.3 | 7.3 | 0 |
| cruel | 10 | 0.3 | 18.3 of 18.3 | 1.7 | 0 | 3/3 | 5 | 18.3 | 18.3 | 0 |
| cruel | 20 | 0 | 18.7 of 18.7 | 1.7 | 0 | 3/3 | 5 | 18.7 | 18.7 | 0 |

After:

| God | Day | Faith (mean) | Hostile | Refused | Plotters | Burning | Warnings found | People who know one | Wary (fear 20+) | Seekers |
|---|---|---|---|---|---|---|---|---|---|---|
| kind | 10 | 96.7 | 0 of 18.7 | 0 | 0 | 0/3 | 0 | 0 | 0 | 3 |
| kind | 20 | 97.3 | 0 of 19.3 | 0 | 0 | 0/3 | 0 | 0 | 0 | 3 |
| idle | 10 | 81.7 | 0 of 18.3 | 0 | 0 | 0/3 | 2 | 8.7 | 0.3 | 3 |
| idle | 20 | 87 | 0 of 18.7 | 0 | 0 | 0/3 | 2 | 9 | 2.3 | 3 |
| cruel | 10 | 0.3 | 18.7 of 18.7 | 1.3 | 0 | 3/3 | 1 | 6.7 | 18.7 | 3 |
| cruel | 20 | 0 | 19.3 of 19.3 | 1.3 | 0 | 3/3 | 1 | 6.7 | 19.3 | 3 |

A kind god's seekers are won over (by the healing) before they find anything; an idle god's seekers
find two of the three things; ordinary people now hear of a warning only from someone close who
found it (about 9 of 19 know one, against all 18 before), and wary people at day 10 drop from 13 to
fewer than 1. A cruel god is still opposed by everyone, and its stones are still burned (3 of 3).

The servant, measured headless (`tests/r18_fix4.test.mjs`) and in the browser: a kill takes under a
game hour once the servant is sent near; with witnesses the watch had the servant within the hour in
every browser run; the trial gave "hanged" when witnesses saw it clearly, "freed" when only one had
seen them together; "Spread my word" reached 5 people, 2 to 4 believing more each time.

## What the tester tried and what I fixed

One tester subagent, which did not trust this report, played the built game in Chromium at 1920x1080
and 1280x720 (deviceScaleFactor 1, keys and mouse, the game's own loop at x4, save and reload). No page
errors, console errors or dialogs. It confirmed: every gift control at the stones (and taking back
from there, paused and running); the seekers, "Looking into you", only seekers finding, a kind god
winning all three over by day 2 and a cruel god losing them by day 2; Lyra clean at the stones, in a
dream and over 66 bubbles in 8 days (but see 2); the servant's making, Release, one at a time, typed
orders, every child order refused (words and clicks), the kill with witnesses, bell, watch, arrest,
trial and hanging, blame only after preaching, the stranger never wanted, preaching, bringing, and a
save and reload in the middle of a kill order.

What it found, each fixed with a test in `tests/r18_fix4.test.mjs` ("tester N"):

| # | Found | Fix |
|---|---|---|
| 1 | "Don't kill Corran", "Never kill Wys" and "Is Corran dead?" gave a kill order; "kill Nell and Kit" quietly killed Nell | Forbidding words and questions give no order (the servant answers "As you say. I will not."); a bare "dead" is no order ("I want Elda dead" is); a child named anywhere in a kill or bring order refuses the whole order |
| 2 | Lyra (and any rescuer) shouted "the presence? Stay down. I'm coming." at a downed villager: rescue lines named `game.player`, and hers were written to the stranger | In the god game rescue lines name the one who is down, and Lyra uses her plain lines |
| 3 | Lyra died on day 1 in every new game: she took Bram's ore job at the quarry, the Mother of Slimes' ground (from before this round) | In the god game she takes no coin job inside a living great one's ground; also "The the mother of slimes!" is now "The mother of slimes!" |
| 4 | The Signs card (X) was rebuilt several times a second, so clicks on a sign were lost | It has a live key: rebuilt only when what it offers changes; the might count updates in place |
| 5 | "…killed Hobb, and nobody saw it" followed by "The watch knows" (a watchman heard the cry) | "Nobody saw it, but Wys heard Hobb cry out who it was." |
| 6 | Clicking a sleeper in bed opened the house card | Someone asleep is picked low and wide along the bed |

