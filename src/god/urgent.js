// Errands nobody stops from (god game; DESIGN §59.1). Someone sent by the god, called to the
// stones, out on a hunt, or standing against (or running from) a raid does not stop on the road
// to talk, and nobody starts a conversation with them until it is done.
//
//   urgent(game, e)   are they on such an errand now?

const KEYS = /^vl:god-(raid|called|hunt|servant|spread|betray|burn|defend)/;
const MODES = new Set(['fight', 'flee', 'support', 'rescue', 'help', 'patient']);

export function urgent(game, e) {
  const G = game?.god;
  if (!G?.active || !e) return false;
  if (MODES.has(e.mode) || e.downed) return true;
  if (KEYS.test(String(e.r?.key || ''))) return true;
  // Before their day is read again (the key changes on their next thought).
  if (G.servant?.is?.(e.id) && G.servant.order && G.servant.order.kind !== 'preach') return true;
  if (G.raids?.sides?.[e.id] && G.raids.on?.()) return true;
  return G.calls?.of?.(e.id)?.answer === 'coming' || !!G.hunts?.huntOf?.(e);
}
