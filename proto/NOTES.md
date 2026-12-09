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

## The author's playtest of Version 2 (December 2026): mechanics, for the round after next

The author played the 3D version and reported these. They asked to fix them in a later round
("the mechanics come another thing"); the round in progress builds more foes, better weapons,
the third arm, magic on your damage and keeping your level until Rebirth.

1. **The mouse gets let go.** When you talk to someone, and when some things happen (cut-ins,
   cards, pop-ups), the captured mouse is released: the pointer appears and moves around, and you
   must click again to get control back. The camera should stay yours; only a panel that needs
   the pointer (typing, picking) should free it, and closing it should take the mouse back
   without a click where the browser allows.
2. **People promise things they do not have.** A villager said he would give the author
   something and did not. People have no idea what they carry. They need a real inventory: what
   they own, what they can and will give, and the game (not Claude) decides; a promise of a gift
   is either kept or not made.
3. **Only one of the three people can be killed.** The author could kill one villager but not the
   other two. Decide with the author what should be killable (Hearthlight's rule: any adult can
   die by your hand, with consequences); today it is uneven and unexplained.
