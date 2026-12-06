// Seeded randomness (proto/DESIGN.md §2.1): the learning foe must be deterministic given a seed
// (tests replay a fight exactly). Never use Math.random() in combat or AI: take `game.rng`
// or make your own stream with `createRng(seed)` / `rng.fork('name')`.
//
//   const r = createRng(1234);
//   r.next()            // [0, 1)
//   r.range(a, b)       // [a, b)
//   r.int(a, b)         // integer in [a, b]
//   r.chance(p)         // true with probability p
//   r.pick(list)
//   r.fork('goblin')    // an independent stream derived from this seed and a name
//   r.state / r.setState(s)   // save and restore a stream

export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function createRng(seed = 1) {
  let s = (typeof seed === 'string' ? hashString(seed) : seed >>> 0) || 0x9e3779b9;
  const base = s;
  const rng = {
    seed: base,
    next() {
      // mulberry32
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range: (a, b) => a + (b - a) * rng.next(),
    int: (a, b) => a + Math.floor(rng.next() * (b - a + 1)),
    chance: (p) => rng.next() < p,
    pick: (list) => (list && list.length ? list[Math.floor(rng.next() * list.length)] : undefined),
    fork: (name) => createRng((base ^ hashString(String(name))) >>> 0),
    get state() {
      return s;
    },
    setState(v) {
      s = v >>> 0;
    },
  };
  return rng;
}
