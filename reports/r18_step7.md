# Round 18, step 7: houses and families

Branch `r18/god-7`, from `main`. Not pushed to `main` or `integration`, and no pull request:
the coordinating session checks it and moves it.

*(Work in progress: this report is filled in as the step goes. The final version replaces this
line.)*

## How to play step 7

- **Click a house.** Every grown person in Hearthvale, and every child, lives under a family
  flame in a real house. Click a house to see its household.
- **Purse and larder.** Each house has a purse, food in the larder, firewood and a roof. It eats
  and earns every morning, and buys what it is short of.
- **The person's card.** It shows their household and up to six bonds.
- **B** shows the whole village's bonds.
- **Families feel things together:** gifts, deaths, a follower's choice, a sick child.
- **Family threads:** quarrels, matches, debts, secrets and griefs heat and cool, and turn.

## Checks (so far)

| Check | Result |
|---|---|
| `tests/r18_god_step7.test.mjs` (new) | 20/20 |
| `npm test` | 2028/2028 before the step 7 file; the full run with it is in progress |
| `node scripts/r18_god_check.mjs --step7` | PASSED at 1920x1080 and 1280x720 |
