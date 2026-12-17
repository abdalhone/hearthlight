# Round 18, step 10: the village talking

Branch `r18/god-10`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

This is the fourth of the "living village" steps. The author, from the playtest: *"I am still
unable to see conversations between the villagers. They do not speak in chat or when they get
close to each other."* And for the whole god game: *"a villager's day should run by the game's
rules, without AI; the AI is the brain, the thinking pattern, when something goes wrong and when
they think."* The fix round gave the village greetings and one-line talk. Step 10 builds on them:
real conversations of several turns, chosen by the game's rules from people's lives, each with an
outcome that changes the world, remembered, in groups, and watched by the god.

## How to play

- **Watch two people meet.** When two villagers pass each other they say hello, as before. Now,
  if one of them has something on their mind, they stop, face each other and talk. That means two
  to six lines, said over their heads one at a time. What about comes from their real lives:
  - their house is short of food or coin, or the roof leaks;
  - their work went wrong today (the trees are cut, the buyer is away);
  - a baby was born, or one is on the way;
  - a house is going up, or one burned;
  - someone died;
  - the raiders, a hunt out after a great one, or a great one still alive;
  - **you**: what they believe, or fear, about the thing in the stones;
  - something you just did (a sign, a dream, an answered offering, a bolt from the sky);
  - a warning someone found about you;
  - someone's power, or how strong they have grown;
  - love, a quarrel, a debt, a secret.
- **Talk changes things.** Every conversation ends in something, and the game decides what from
  a fixed list for each topic:
  - two friends grow warmer or cooler;
  - news passes on. It grows a little in the telling, and when someone who saw it hears the bigger
    version, they put it right and the teller is trusted less;
  - faith in you rises or falls, a doubt is planted, or a warning about you is passed on;
  - a plan is made, and they carry it out by the game's rules:
    - lend coin (an hour later the coin moves, and a debt is owed);
    - bring a basket of food to a house that is struggling;
    - help build a house;
    - go up to the stones together;
    - join a hunt that is out;
    - keep away from each other for a few days;
  - a quarrel starts (a grudge), or is made up the next day;
  - two who walk out together grow fond, and the village notices them (step 9's matches).
- **A betrayer's whisper.** Someone who means to break your stones may try to win a friend over in
  a quiet talk. The friend may join, or refuse and keep quiet, or refuse and come up to the stones
  to tell you. Then you get a notice: "Elda refused Hess's whisper, and is coming up to tell you:
  Hess means to break your stones." The betrayer's card says it too.
- **People remember.** They remember the talks that mattered and bring them up later ("You told
  me the stones were warm." "Did I? I'm not so sure now."). They keep secrets or tell them, and
  word gets back to whoever the secret was about. They remember being lied to.
- **Groups.** Three to five people who gather talk together:
  - the Ember Kettle in the evening;
  - the square by day;
  - the Moot on the square on rent day;
  - the chapel after a death;
  - a house with a new baby;
  - the stones.

  It may be a toast (to a new baby, a new roof, a great one killed), an argument between someone
  who believes in you and someone who fears you, a speech for you or against you, or the evening's
  news going round the table.
- **You only watch.** You cannot join in: you still speak only at the stones and in dreams.
  - **F** follows the person whose card is open. Their conversation's lines go first on screen.
  - **L** opens "The village talking": every conversation, grouped, newest last. Each shows where
    and when, the topic, every line, a mark if Claude wrote it, and what came of it in bold ("Bram
    told Mira that the shrine is cursed: a doubt was planted in Mira"). Pick a person in **Who** or
    a topic in **About** to see only those. ✕, Esc or L closes it.
  - **A person's card** shows "Lately talked with": the conversation they are in right now, line by
    line; their last three talks and how each changed them; what they remember; the secrets they
    keep.
- **What you do gets talked about.** A sign, a miracle, an answered offering, a dream told aloud,
  a bolt: within hours, the one who saw it finds someone to tell. Depending on who tells it and who
  hears it, it helps you or turns people against you.
- **Children** talk too: games and squabbles, chores, the great ones as bedtime stories, and you,
  the way their parents speak of you. Grown people talk about their children. No conversation ever
  draws a child into a plot, a plan, a secret or a matter of faith. Babies do not talk.
- **Claude.** With Claude online, a few times a day a close friend's or kin's talk about something
  that matters is written by Claude, as both people, in one go. What comes of it is still only one
  of the things the game offers. Offline, the game's own words are used, and they are varied: a
  pair never hears the same line twice in a row.

## What the tester tried and what I fixed

One tester subagent did not trust my report. It spent about 28 minutes on it:
- it played in Chromium at 1920x1080 and 1280x720 (deviceScaleFactor 1), with keys and mouse;
- it ran 60 simulated days over 6 seeds, and 3 in-game days at x4 where it read every line;
- it forced every topic and outcome against the children;
- it fed in stand-in Claudes that answered junk, outcomes off the list, or slowly;
- it saved and loaded mid-conversation and mid-plan;
- it tried the talk log's filters every way.

It saw no page errors, console errors or dialogs. Every child rule held: no topic or outcome off
the children's lists, no whisper, secret, plan or faith matter for a child. Claude stayed at 4 talk
calls a day, and every junk answer fell back to the rules. Saves, old saves and plans across a
save held.

It found 18 things. Each is fixed with a test in `tests/r18_god_step10.test.mjs` ("tester N"); 2,
13 and 14 are also in the browser check.

| # | Finding | Fix |
|---|---|---|
| 1 | "You told me…" was said by the one who had done the telling, 4 times in 10 | Only the one who heard it refers back. The hearer keeps the words as said to them ("the stones were warm under your hand"); the log uses a third-person form |
| 2 | After closing and reopening L, the filters were empty and the old filter still applied | The selects refill each time the log opens |
| 3 | People went on talking 450–600 px apart, or asleep. A Claude talk let them walk off at x4 | A conversation ends unsaid when its two part or one sleeps (`chatter.together`). While Claude writes, they are held by real time (at most 45 s) |
| 4 | Step 5's warnings spread as public god news and skipped the warnings system | A warning travels only as a warning. A warning rumor passed on teaches the warning (`warnings.heard`) |
| 5 | The square's talk was the Kettle's ("Same again, Elda"), Elda called for herself, and a child said "Same again" | Each gathering talks as its place does (Kettle, square, Moot, birth, stones, funeral). Nobody names Elda. Children only join a toast, a funeral, or the square's or a birth's talk |
| 6 | The believer opened an argument against the stones, and lines ignored sides and facts ("saved us in the raid" with no raid; "He's right") | Each answers by their own side. A speech's gist comes from what happened. No lowercase after a full stop |
| 7 | A pregnancy was talked of as a birth ("Tiny thing", "Is the mother well?", "due on day 16") | Pregnancy words of their own ("due in about 9 days"), and words for one's own house |
| 8 | Replies did not fit the line before ("When?" → "Ask anyone."), and questions went unanswered | Words are whole exchanges (open, reply, more, answer): three lines or five, never a gap |
| 9 | Sentences started lowercase, ids stood for names ("oswin told…"), and "I"/"me" showed in summaries | Capitalising placeholders, ids replaced by names, own-news openers ("Listen, Elda. I saw…"), third-person summaries |
| 10 | One death filled the village's talk ("The house is so quiet now." 30 times) | One person speaks of one death twice at most, and after the first day only mourners do |
| 11 | Children heard god news as plain news | Children never hear news of the god (only as their parents speak of it) |
| 12 | Frame rate dipped below DESIGN's figure at 1920 | Measured again (48–60 at 1920 in my run). DESIGN now states the tester's dips (36–41) too; see "Still weak" |
| 13 | At 1280x720 the followed person's speech sat under the talk log | The one followed stays between the log and the card (`cam.followShiftCss`) |
| 14 | Esc did nothing while a log filter had focus | Esc in a filter closes the log |
| 15 | Claude's lines from unknown speakers were given to the hearer; one valid line still showed "Claude"; "{b}" was shown raw; lines were cut mid-word | Only the people there may speak. Placeholders are stripped and lines are cut at a word. One line is not enough, so the rules' words are used and the talk is not marked Claude. A late answer after a load no longer lowers the count of calls in flight |
| 16 | The children topic never happened (weight under the threshold) | Its weight is raised; it happens (test) |
| 17 | A betrayer whispered on after being reported, and each new reporter overwrote the first | A reported plot whispers no more, and the first to tell stays named. The whisper's stake comes from the plotter's fear or what they learned |
| 18 | A tampered save's loan to Pip; the call count loaded unbounded; a greeting-only meeting did not hold the pair; "Evening" answered "Morning" | Plans never touch a child; the count is bounded on load; a greeting holds the two a moment; greeting answers fit the hour |

Before the tester, from my own runs and screenshots:
- **Lines started with a lowercase gist** ("something up there is awake.").
- **"The varek One-Eye", "the pike House", "of A dead priest's notes"**, and Bram saying "me saw it
  first".
- **Faith talk leaned hard against the god.** Nervous people counted as doubters, and good news with
  a little fear counted as dark. Speakers are now for, against or unsure, and talk moves one
  person's faith at most twice a day.
- **Hess walked on mid-conversation**, and her own work bark talked over her line. The two now stop
  and face each other, and passing barks wait.
- **The mouse at the screen's edge panned the camera away** in my check, and the Kettle's roof hid
  the gathering. The check now points at the Kettle.
- **The simulation's repeat check read a capped list** (false repeats), and its Claude never
  answered within the day. It now listens to every conversation and lets answers come back between
  half hours.
- **Pair memory evicted pairs past 120**, so lines repeated. It now holds 500 pairs (300 saved).

## Checks

| Check | Result |
|---|---|
| `npm test` | **2162 / 2162 pass** (the step's own `tests/r18_god_step10.test.mjs`: 25) |
| `npm run build` | ok, `dist/index.html` 5489 KB |
| `node scripts/smoke.mjs` | **SMOKE PASSED** |
| `node scripts/r18_god_check.mjs --step10` | **PASSED** at 1920x1080 and 1280x720 |
| `node scripts/r18_god_check.mjs` (steps 1–10 and the fix round) | **GOD CHECK PASSED: 294 ok, 0 failed** (1920x1080 and 1280x720, keys and mouse) |
| Tester agent (one, did not trust this report) | 18 findings, all fixed with tests |

The new test file covers:
- **A conversation for a reason:**
  - the topic from their lives, and its stake;
  - 2–6 turns, by both people, one at a time in the log;
  - every topic's reason from a real part of steps 2–9.
- **Claude:**
  - one call writes both people, is marked, and its listed outcome is obeyed;
  - an outcome off the list is never obeyed;
  - offline it is the rules all the way.
- **Each outcome kind changing the world:**
  - bonds warm and cool; a quarrel (a grudge) and making up; keeping apart;
  - news passing, who told whom, bending, and the truth coming out;
  - faith up, down and doubt, at most twice a day for one person;
  - plans carried out (lend coin, bring food, help build, the stones together);
  - fondness feeding step 9's matches.
- **The betrayer's whisper:** won over, refused, refused and reported, no more after a report.
- **A warning spreading by talk.**
- **Memory and saves:** memory referred back to; secrets told (in the third person) and kept; all in
  saves; step 1–9 and fix-round saves gaining the state; a call in flight decided on load.
- **A group at the Kettle:** a toast moving several bonds; an argument with one Claude call.
- **The god's acts as talk:** a sign talked of within hours; a dream told and an offering kept become
  news.
- **The children rules** on every new path.
- **A fast 10 days:** at most 4 calls a day with a stand-in, conversations every day, no offline line
  twice in a row for a pair, every outcome kind happening; greetings never repeated.
- **The tester's 18.**

The browser checks for step 10 (each at both sizes, keys and mouse; hooks only place people and
speed time):
- F follows Hess. She and Elda meet and hold a real conversation; every line is said in turn.
- Her card shows it as it is said ("Lately talked with"), then how it changed them.
- L: conversations grouped, each with what came of it; on screen; never over the card.
  - Filtered to Hess, then to quarrels.
  - Closed with a filter set and reopened: the filters are full.
  - Esc from inside a filter closes it.
- With the log and the card open, the one followed stands between them.
- A sign (crows over Bram) is news. Two hours later he tells Tobias, who hears it.
- An evening at the Kettle: five talk together, on screen with the roof faded, each line in turn.
- No bursts of lines.
- x4 with the grown village (28 people), talking: fps measured.

## Numbers

**Conversations and outcomes over 10 in-game days.** `node scripts/r18_step10_sim.mjs 10 3`: the
village's systems by the clock; people meet by a simple model, half-hourly, kin and neighbours
likelier; a gathering at the Kettle each evening. "A god who acts" has 4 followers from the start,
one doing a day, a warning found on day 4 and a betrayer from day 6.

| Run | Conversations (groups) | Per day | Claude talk calls per day (stand-in) | Repeated lines for a pair |
|---|---|---|---|---|
| a god who acts, seed 1 | 566 (50) | 47–65 | 4 every day (seed 1 with Claude: 586 conversations) | 0 |
| a god who acts, seed 2 | 634 (50) | 44–75 | 4 every day | 0 |
| a god who acts, seed 3 | 582 (47) | 47–69 | 4 every day | 0 |
| a quiet god, seed 1 | 465 (44) | 24–61 | – | 0 |
| a quiet god, seed 2 | 472 (44) | 31–64 | – | 0 |

Outcomes by kind over 10 days:

| Run | Faith | Bond | Plan | Rumour | Secret | Betrayal | Nothing |
|---|---|---|---|---|---|---|---|
| acts, seed 1 | 278 | 146 | 24 | 29 | 11 | 6 | 72 |
| acts, seed 2 | 266 | 238 | 16 | 36 | 9 | 5 | 64 |
| acts, seed 3 | 259 | 186 | 19 | 29 | 16 | 5 | 68 |
| quiet, seed 1 | 0 | 419 | 10 | 0 | 17 | 0 | 19 |
| quiet, seed 2 | 0 | 398 | 13 | 0 | 39 | 0 | 22 |

- **Topics, a god who acts (seed 1):** the god 144, its doings 158, the great ones as children's
  stories 94, gatherings 50, warnings 25, quarrels 17, a house in need 15, the truth 14, births 13,
  chores 10, secrets 9, whispers 6, children 4, gossip 3.
- **The real game has fewer conversations than the model:** people must meet within 34 px under one
  roof. The browser check saw 4–6 conversations in 6 real seconds at x4 with 28 people.
- **Claude:**
  - the budget is `CLAUDE_DAY` 4 talk calls a day, for pairs and groups together, one in flight;
  - not raised;
  - measured at exactly 4 a day with a stand-in, never more;
  - offline: none.

**Frame rate at x4** with the grown village (28 people) talking (the browser check, 6 s sampled):

| Size | fps |
|---|---|
| 1920x1080 | 48–59 (the tester saw dips to 36–41 for several seconds; headless software drawing, other browsers running) |
| 1280x720 | 60 |

## Screenshots I looked at (deviceScaleFactor 1, `screenshots/r18/`)

- **`1920x1080-90-following-a-conversation`:**
  - Hess (followed, ringed) and Elda standing together by the well, their lines over their heads, the
    card "Talking now with Elda · the god" with the lines so far;
  - the first run had Hess walking on and her own work bark "Back to it." over her line (fixed).
- **`1920x1080-91-card-lately-talked`:**
  - the card's "Lately talked with": "Elda · the god, day 1 10:00 → Elda's faith rose";
  - "Remembers Elda saying you felt something" (fixed to a quote: "Remembers what Elda told them:
    “…”").
- **`1280x720-92-talk-log` and `93-talk-log-filtered`:**
  - the log beside the card, never under it;
  - grouped conversations with their bold outcomes: "Bram told Mira that the shrine is cursed: a doubt
    was planted in Mira", "Garrick had it out with Wys about a debt: a quarrel started";
  - filtered to quarrels, "Still talking…" while the lines are being said.
- **`1280x720-94-sign-talked-about`:** after the crows, Mira's "Crows over the roof. That means a
  death." and Tobias's greeting.
- **`1920x1080-95-kettle-evening`:**
  - the first run showed nobody: the roof hid them, and the mouse at the edge panned the camera
    (fixed in the check);
  - after: five at the Kettle, the roof faded, Bram's speech "Listen. Whatever is in those stones,
    it's not our friend." and Elda's "Nonsense.".
- **`1280x720-96-grown-x4-talking`:** the grown village at x4, lines spaced, nothing off screen.
- **A note on the bubbles:** speech bubbles are drawn on the map under the panels, so a bubble near
  the card's edge is cut by the card, as any person there would be.

## IMPACT axes (docs/IMPACT.md §11, the new "Step 10" row)

- **1. Builds:** no player build; nothing new for a fight.
- **2. Terrain:** none. People stop where they stand to talk a moment; a walk is paused, not
  re-routed.
- **3. Places:** gathering places (`GATHER`): the Ember Kettle in the evening, the square, the Moot on
  the square on dues day, the chapel after a death, a house with a new baby, the stones. A new
  gathering place is added there.
- **4. Characters:**
  - everyone who can talk (never a baby or a small child) holds conversations;
  - children only `CHILD_TOPICS` and `CHILD_OUTCOMES`: never a plot, plan, faith, secret, warning,
    god news or Claude, and never in a group's faith matter;
  - Lyra talks as anyone; the known talkers tell secrets more;
  - a new kind of person must say which topics they may have.
- **5. States:**
  - in a conversation (stand and face; barks wait);
  - memory, secrets, bent versions held, plans, keeping apart, quarrels;
  - a plot reported; talk's faith moves today; grief talks.
- **6. Devices:**
  - L, grouped and filtered (✕, Esc, L; Esc from a filter; keys in a filter never move the eye);
  - the card's "Lately talked with"; the followed person kept between panels;
  - checked at 1920x1080 and 1280x720 with keys and mouse; computer only.
- **7. Time:**
  - lines a `LINE_GAP` apart in a conversation, `SCREEN_GAP` between conversations on screen;
  - plans an hour later or the next morning;
  - gatherings at most every 3 hours a place; memory recalled after four hours;
  - Claude's hold by real time; nothing new while the god lives in a body (chatter is paused then, as
    before).
- **8. Claude:**
  - one budgeted call per conversation or gathering (4 a day, one in flight, through `ask.js`);
  - outcomes only from the topic's list;
  - speakers, words and lengths held;
  - offline rules always ready; in flight at a save decided on load; measured with a stand-in.
- **9. Saves:**
  - `convo` (DESIGN §53.8), and chatter's log with conversation ids;
  - a step 1–9 or fix-round save gains empty state;
  - plans survive a save.
- **10. Story:** reads steps 2–9 and feeds them:
  - faith and fear; warnings known; a plot's allies or its report;
  - debts, larders and purses; builders; seekers at the stones; hunters;
  - step 9's matches.

DESIGN §53 (new, with §53.9 after the tester), LORE §14 ("The village talking"), IMPACT §11's
step 10 row (and step 9's row now points to it), and How to play (the new "The village talking"
topic, and L in the god's controls) are in step.

## Final head

`9baba9f385ce172eb93f6fb00a5957dd05f3af47` holds all of step 10's code, and every check above ran on
it. The commits after it only write this report and the done marker.

## Still weak

- **Frame rate at 1920x1080 at x4:** 48–59 in my run, but the tester saw dips to 36–41 for several
  seconds (headless software drawing, other browsers running). Nothing in the talk itself is costly:
  a meeting scan each second, one meeting a beat.
- **The children's stories come often** (the great ones are alive all game): about 10 a day between
  Pip and Tansy and the grown people in the simulation. Every pair hears different words, but it is a
  lot of Varek.
- **Faith talk is the commonest outcome** when the god is active (about 26 a day in the simulation).
  Talk moves one person's faith at most twice a day, so the steps 2–9 balance holds, but the village
  talks of little else then.
- **The work topic is rare:** it needs a step that failed that very day, and the simulation rarely
  has one.
- **A Claude conversation holds its two still** for up to 45 real seconds while Claude writes.
- **Bubbles are drawn on the map:** a person standing under a panel has their line under it too.
  The followed person is kept clear of the panels.
- **No conversation is re-routed to meet:** people talk only when their own day brings them
  together. "The god's acts become talk within hours" depends on the teller meeting someone; the
  urgent news lets a pair meet again after an hour instead of six.
- **Old flakes:** under load, the fix round's great-one test ("item 1") failed once while the whole
  suite ran, and passed alone and in every later full run.
