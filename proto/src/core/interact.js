// "E": one key, many things to do (proto/DESIGN.md §2.6). Pure. Every system that has something
// the player can use OFFERS it each step; BASE picks one, shows its hint, and runs it on E.
// So PEOPLE (talk), GROWTH (pick up loot, open a chest) and the story (read the note) never
// fight over the key or the prompt.
//
//   game.interact.offer({ id, at, label, use, range = 2.2, priority = 0, key = 'E' })
//     at: an entity ({ pos }) or a point { x, z }; use(game): what happens on E
//   (main.js, after the systems' update) game.interact.resolve(player) -> the chosen offer | null
//   game.interact.current                     the chosen offer of the last step (tests, HUD)
//
// Offers last one step: offer again every update while it stands. The choice: in range, then
// the highest priority, then the nearest. A tie keeps last step's choice (no flicker).

export function createInteractions() {
  let offers = [];
  let current = null;
  const ia = {
    get current() {
      return current;
    },
    offer(o) {
      if (!o || typeof o.use !== 'function' || !o.at) return;
      offers.push({ range: 2.2, priority: 0, key: 'E', label: '', ...o });
    },
    resolve(player) {
      let best = null;
      let bestD = Infinity;
      if (player && player.alive) {
        for (const o of offers) {
          const p = o.at.pos || o.at;
          const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
          if (d > o.range) continue;
          const better = !best || o.priority > best.priority || (o.priority === best.priority && (d < bestD - 0.05 || (Math.abs(d - bestD) <= 0.05 && current && o.id === current.id)));
          if (better) {
            best = o;
            bestD = d;
          }
        }
      }
      current = best;
      offers = [];
      return best;
    },
    clear() {
      offers = [];
      current = null;
    },
  };
  return ia;
}
