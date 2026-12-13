// The stones' quiet (god game; DESIGN §44.7, LORE §14: "the clearing is quiet even when the
// wood is full of wolves"). In a god game, someone on the road to the old shrine (a pilgrim:
// their day's entry is the shrine's) or standing near it is left alone by beasts: no creature
// starts a fight with them, and one already after them lets them go. Raids and bandits are
// beasts and men of the night and the road; this is only the god's own road.

export const QUIET_RADIUS = 160; // px around the shrine

export function sheltered(game, e) {
  if (!game?.god?.active || !e || e.species) return false;
  if (String(e.r?.key || '').startsWith('vl:god-')) return true;
  if (e.behavior?.own?.day?.entry?.god) return true; // Lyra on her own way to the stones
  const s = game.god.shrine;
  return !!s && Math.hypot(e.x - s.x, e.y - s.y) <= QUIET_RADIUS;
}
