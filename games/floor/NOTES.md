# The author's notes after playing (December 2026)

**Status: paused by the author.** "It's good, but do not continue. Maybe later." Nothing below is built.
Do not start on it until the author says so.

## What the author wants changed
1. **Being seen searching.** Going through somebody else's things must look strange and raise suspicion. (Today it does,
   by 18 when seen, `RULES.searchOtherSeen`, but it does not feel clear.)
2. **Clues spread out** over the whole floor, harder to find them all. (Today: five things, all in the person's own room.)
3. **Question the others too**, not only be questioned.
4. **Chores:** press E again and again to keep the bar in the green zone, for 3 seconds in all. More kinds of chores: they repeat.
5. **Questions repeat.** More kinds, more wordings.
6. **Voting:** let the player say in their own words why they vote for somebody.
7. **He and she** for the people, not they/them, here and in the older games. (Each person already has `sex` in `facts.js`.)
   Check the grammar of every line too: the author met a "we" line that read wrong.
8. **The vote must have a result.** Three voted against Oscar and nothing happened to him.
9. **Hints by hand:** the player writes the hints, or clicks a part of a memory to keep it. When somebody asks,
   the game brings up the kept hint that fits.
10. **The body changes with time:** it starts to smell or look a little wrong (the author's idea, asked as a question).
11. **A dead body must matter.** It lies in the middle of the floor and nobody says anything.
12. **Neighbours with an AI** should keep notes of their own.

## What was behind it in the code
- **Blocked doors (a mistake):** the doors between the two rooms of apartments 1 and 2 are blocked on both sides by the
  small phone tables (`bedroom()` in `layout.js`). The layout test does not check these doors.
- **Killing after day 3:** still possible on every later night, never by day. The screen does not say so in the morning.
- **Voted, not thrown out:** only the player can lose by a vote. Anybody else always "answers everything rightly" (`closeMeeting`).
- **Suspicion after changing body:** it is kept for each person, and the panel does switch to the new one. But all start
  between 6 and 19, so it looks as if nothing changed. It needs to be shown.
- **The dead body:** found in the morning with one notice, then it is taken away. Nobody talks about it.
- **AI memory:** the AI gets the fact, the mood and the last five lines of talk. It writes no notes.

## Not clear, ask the author
- "My brother in the game has no job, as well as Hug[o]": is it that their stories are alike, or that work is missing?
