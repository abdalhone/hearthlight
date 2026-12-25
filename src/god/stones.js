// Standing at the god's own place (talk.js, brief.js, calls.js read it): where it is worshipped now
// (the stones, a new altar, a claimed statue). A god with no shrine hears nobody "at the stones".

export const SHRINE_REACH = 64; // px from the shrine that counts as "at the shrine"

export function atStones(game, e) {
  const G = game?.god;
  const s = G?.seatPoint ? G.seatPoint() : G?.shrine;
  return !!s && !!e && Math.hypot(e.x - s.x, e.y - s.y) <= SHRINE_REACH;
}
