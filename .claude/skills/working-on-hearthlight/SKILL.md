---
name: working-on-hearthlight
description: How to work on Hearthlight, the author's god game. Use it for every change to this repository (a fix, a feature, a prompt, the UI, a test): how to spend little of the author's usage, how to think as the player, what every AI prompt must contain, what the screen may show, and when work is done.
---

# Working on Hearthlight

Hearthlight is a god game played on a computer with keyboard and mouse. The player is an old,
forgotten power that lies under a ruined temple in Whisperwood. It sees the vale from above. It
speaks only at its temple and in dreams, and it acts only through the people who follow it.
Every rule below serves one goal: when the author plays, the game does what a player would expect.

## 1. Spend little: the author's usage pays for everything

- One session does the work. Start no other sessions, sub-agents, reviewers or testers unless the
  author asks for them.
- Read only the code the change needs. Search for the exact names first, then read just those lines.
- While working, run only the tests for the files you changed. Run the full suite once, at the end.
- Browser checks: write one scripted check for what you changed and run it once, at the end. If
  it fails, fix the code and rerun that check only. Don't loop on screenshots, and don't replay
  the whole game.
- Keep command output short (`tail`, `grep`). Long logs cost usage and help nobody.
- If a fix needs a big rewrite or a lot of usage, say so in one line and ask first.

## 2. Think as the player before you build

Before you write code, play the moment in your head, step by step, from the player's chair:
what they click, what they type, what they see next, and what they would expect to happen.
Build what they would expect, not the smallest thing that satisfies the words of the request.

- **Talking is a conversation.** Whatever the player says to someone continues what was said
  before. Each new line must know the earlier lines of that conversation.
- **Orders are done, not just answered.** An order is acknowledged in one short line. Then the
  person goes and does it, by the straight way, with no side errands. Only after it is done (or
  failed) do they report, and only then may they ask whether they did well.
- **A call is not a cage.** Someone called to the temple comes, listens, and is free to leave:
  when the talk ends, when they choose to, or after a while.
- **Power must show.** A person holding a large share of a gift is far stronger than one without.
  With a healer or ward behind them, they take on fights they could not face alone. A follower
  asked to fight a foe they can beat goes.
- **Raids are fought.** When a raid comes, the followers who can fight go and fight it, the
  gifted ones first.
- When a request is unclear, choose what a player would most likely want, and say what you chose
  in one line of your report.

## 3. The minds: what every AI prompt must contain

A person's mind (Gemma, Claude, or the offline rules) can only be as good as what it is told.
Every prompt that speaks for a person gives the model all of this, in plain words:

1. **Who they are**: name, age, job, family, nature, what they want, what they fear, and anything
   recent that matters to them.
2. **Where they are and what it is**: for example "at the ruined temple in Whisperwood, before
   the stones over the place where the power lies sleeping", not just "some mossy stones".
3. **Who the voice is to them**: what they know and believe of it, how strong it is now, what it
   has done for them and for the village (gifts, healing, harm), and what it has asked before.
4. **The conversation so far**: the last lines between them and the voice, in order, ending
   with the newest.
5. **What they are doing now**, and the order they are carrying out, if any.
6. **What is asked of them now**, with the reply's shape: the JSON keys, each one explained.

More rules for the minds:

- **The game decides, the mind words it.** The rules choose what happens; the model gives the
  words and, where the game offers it, a choice from a fixed list.
- **Short and in character.** Plain spoken words, no narration, no talk about being a model.
- **Children** (under 16) are never killed, given gifts, sacrificed, sent, called, made servants
  or taken. Every prompt and every rule keeps to this.
- **Lyra** is an ordinary villager in the god game, and she lives for herself.
- **No secrets in the repo.** Keys and the author's personal details never go into code,
  prompts, saves, commits or messages. Keys live only in the player's browser.

## 4. What the screen may show

- **No plumbing in the game.** No model names, try counts, "listening", "asking", "who answered"
  marks, or notices about AI calls. Whether a mind is online belongs in Settings → Minds, as one
  short line. If something goes wrong there, Settings says it in plain words.
- **The person's card** shows that person only, in order: name and what they do, their faith in
  the voice, their gift, what they are doing now, and the actions you can take. It shows no other
  villager's messages. It is compact, and it fits a 1280×720 screen without scrolling the page.
- **Interface size** (Settings) scales every panel, card, label and button in the game, the
  god's view included. Any new UI must follow it.
- Every panel can be closed (Esc and a visible close button). No `alert()` and no `confirm()`.
- Design for a computer with keyboard and mouse. Don't design for phones or check phone screens.

## 5. The world and the code

- The vale keeps its tile coordinates (0..159 by 0..119): saves and missions refer to things by
  position. The wider world lies around it (`src/world/wilds*.js`).
- `DESIGN.md` is the contract between modules; `docs/LORE.md` is the canon. Keep both in step.
- Before you call a change done, walk `docs/IMPACT.md`. Teach every system in an axis's row
  about any new value you add to that axis, and keep IMPACT.md current.

## 6. Done means

1. The player's moment from section 2 works as a player would expect, and you checked it once
   with a scripted check.
2. The tests for the changed files pass, and the full suite passes once.
3. `npm run build` succeeds.
4. The commit message names the IMPACT axes the change touches and what was done for each.
5. Finished work goes to `main` (and `integration`) on GitHub, because the author's `update.bat`
   pulls `main`. Work-in-progress branches are fine until then.
6. The report to the author is short and plain: what changed, how to try it, and what is still
   weak. No code words, no file names, no test counts unless asked.
