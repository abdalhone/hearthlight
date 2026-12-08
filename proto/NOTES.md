# Thornwood Edge: notes for later

The author's next ideas, to be designed and built in a later round, together with the author.
Recorded here as the brief records them. **Build nothing of them now**: no code, no cards, no
hooks for them in this round.

- **Dark deals**: make an evil bargain with someone, trading part of your health, your loyalty or
  something else you own, for strength.
- **Serving someone**: for example a powerful stranger takes you as his protector or personal
  guard and leads you toward a kingdom where he wants something.
- **The binding vow**: the deal is sealed by magic, and the magic punishes betrayal. The doubled
  damage is one of the possible punishments, not the only one (the author's correction,
  December 2026): if you harm the person you are bound to, every point of damage you deal him
  can come back to you doubled. Which punishment a vow carries, or how several combine, is part
  of its terms, set when it is made. Other punishments are still to be designed with the
  author; nothing beyond the doubled damage is decided.
- **How a binding vow ends** (the author asked whether it is death, both agreeing, or a stated
  end): all three, set as terms when the vow is made: the death of either party; both agreeing
  to release it; or its stated term running out (a time, or a task done: "until we reach the
  capital"). Possibly a fourth: breaking it alone at a terrible price (for example a lasting loss
  of maximum health). To be decided with the author.

## Where they would plug in (for whoever designs them; nothing built)

- A deal's price and gain would be `game.mods` sources (`deal:<id>`: `hpMax` down, `damage` up),
  like gear and cards (DESIGN §9.3), and the person's side of it would live with PEOPLE (§13).
- The vow's doubled return (one of its possible punishments) would be one rule in FIGHT's
  `combat.damage` (§8): damage the player deals the bound person also hits the player, times two.
- Its terms (death, both agreeing, a stated term, breaking it alone) would be story state
  (PEOPLE) with events of their own, added to `core/events.js` when they are built.
- The Ledger could one day show a vow's terms, or flicker when the other party means to break it
  (its Truth-sense, DESIGN §10.4).
