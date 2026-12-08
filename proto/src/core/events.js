// The event bus (proto/DESIGN.md §3). Every module talks to the others through it, or through
// the small APIs on `game` (§2). Pure: no DOM, testable in Node.
//
//   const bus = createEvents();
//   const off = bus.on('combat:hit', (e) => …);   // returns the unsubscribe function
//   bus.once('chapter:end', fn);
//   bus.emit('combat:hit', { attacker, target, … });
//   bus.clear();                                   // a restart drops every listener
//
// A listener that throws is reported (console.error) and never stops the others, so one
// builder's bug cannot freeze the loop. Emitting inside a listener is fine (it runs at once,
// depth-first). Event names are listed in proto/DESIGN.md §3; `EVENTS` below is the same list,
// so a typo shows up in tests (`known(name)`).

export const EVENTS = Object.freeze([
  // core (BASE)
  'game:ready',
  'game:pause',
  'game:resume',
  'game:restart',
  'game:dispose',
  'input:action',
  // entities (BASE)
  'entity:spawn',
  'entity:remove',
  // combat (FIGHT)
  'combat:windup',
  'combat:attack',
  'combat:hit',
  'combat:miss',
  'combat:guard',
  'combat:parry',
  'combat:roll',
  'combat:stagger',
  'combat:stamina',
  'combat:down',
  'combat:spare',
  'combat:blind',
  'combat:finish', // FIGHT: a beaten foe struck down for good { entity, by, witnesses, at }
  'combat:retry', // FIGHT: the player gets up after falling { entity, at }
  // the learning foe (FIGHT): what the opponent model publishes (DESIGN §7)
  'player:token',
  'foe:seen',
  'foe:flee',
  'foe:escaped',
  'foe:return',
  'ai:learned',
  'ai:predict',
  'ai:intent',
  'ai:outadapted',
  'ai:habit',
  // growth (GROWTH): XP, levels, the 1-of-3 pick, loot and gear (DESIGN §9)
  'xp:gain',
  'growth:level',
  'growth:offer',
  'growth:pick',
  'growth:stats',
  'loot:drop',
  'loot:pickup',
  'gear:equip',
  'gear:unequip',
  // the Ledger (GROWTH): the player's secret system (DESIGN §10)
  'ledger:meter',
  'ledger:stage',
  'ledger:line',
  'ledger:foresight',
  'ledger:flicker',
  'ledger:open',
  'ledger:close',
  // people (PEOPLE)
  'person:near',
  'person:far',
  'talk:open',
  'talk:close',
  'talk:say',
  'talk:reply',
  'person:mood',
  'person:join',
  'person:leave',
  'person:attack',
  'person:truce',
  'person:discord',
  'camera:lock', // BASE: the view locked on a foe (Q, middle click, Tab) or let go { target | null } (SOUND)
  'body:step', // RENDER: a 3D body's foot touched down (its own gait) { entity, foot } (SOUND footfalls)
  'person:speak', // PEOPLE: words said aloud over someone (a speech pop-up) { person, text } (SOUND murmurs)
  // story (PEOPLE)
  'story:beat',
  'story:deed',
  'item:pickup',
  'chapter:start',
  'chapter:end',
  // camera and HUD (BASE)
  'camera:cutin',
  'camera:cutout',
  'hud:open',
  'hud:close',
  // the world (WORLD): the player walked into another place (DESIGN §6)
  'world:area',
]);

const KNOWN = new Set(EVENTS);
export const known = (name) => KNOWN.has(name);

export function createEvents({ onError = (name, err) => console.error(`[events] ${name}:`, err) } = {}) {
  const map = new Map(); // name -> Set<fn>
  const bus = {
    on(name, fn) {
      if (typeof fn !== 'function') return () => {};
      let set = map.get(name);
      if (!set) map.set(name, (set = new Set()));
      set.add(fn);
      return () => set.delete(fn);
    },
    once(name, fn) {
      const off = bus.on(name, (e) => {
        off();
        fn(e);
      });
      return off;
    },
    off(name, fn) {
      map.get(name)?.delete(fn);
    },
    emit(name, payload = {}) {
      const set = map.get(name);
      if (!set || !set.size) return 0;
      let n = 0;
      for (const fn of [...set]) {
        try {
          fn(payload, name);
          n++;
        } catch (err) {
          onError(name, err);
        }
      }
      return n;
    },
    count(name) {
      return map.get(name)?.size || 0;
    },
    clear() {
      map.clear();
    },
  };
  return bus;
}
