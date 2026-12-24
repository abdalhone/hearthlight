# Round 18, fix round 4: take back at the stones, seekers, Lyra never the stranger's, the god's servant

Branch `r18/god-fix4`, from `main` (`6db3102`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it. DESIGN §57 is the contract. Tests:
`tests/r18_fix4.test.mjs`.

(Draft: in progress. The tester's findings, the final checks and the final head come at the end.)

The author, playing Version 30: *"I am unable to take people's power when they are near the shrine
because the take options disappear. Still hating me is very easy: remove the thing in the map that
would make them hate me and make them very rare, and it shouldn't be the job for everyone to find it;
make it so there are people who try to find out if you are bad or not. Lyra still talks about me. I
want someone I can give orders to: to kill, to do stuff, who does as I say and tells people stuff
just so I would like him."*

## The numbers so far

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
