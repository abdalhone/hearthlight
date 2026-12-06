// GROWTH's module (proto/DESIGN.md §9): XP, levels, stats, the 1-of-3 pick, loot, inventory and
// gear. This is BASE's PLACEHOLDER: XP for a downed foe, a level-up that pauses the game and
// offers three placeholder cards, so the pause-and-pick seam can be seen. GROWTH replaces the
// body of this file (and adds files under proto/src/growth/**) and keeps the API below.
//
//   install(game) -> growth system:
//     update(dt, t)
//     level, xp, xpNext, points            read-only numbers (the HUD corner, tests)
//     stats -> { strength, agility, vitality, focus }   points spent (C panel)
//     held() -> [{ id, level }]            picked cards
//     offer() -> cards[]                   open the 1-of-3 pick now (pauses: reason 'panel:levelup')
//     inventory() -> items[], equipped() -> { weapon, charm, boots }
//     open('character' | 'inventory')      the C and I panels
//   It turns everything into game.mods sources ('stat:*', 'gear:*', 'card:*'); FIGHT and the
//   Ledger read only game.mods. XP comes from facts it listens to (combat:down, combat:spare,
//   ai:outadapted, story:deed), never from other modules handing out XP.
//   Events: xp:gain, growth:level, growth:offer, growth:pick, growth:stats, loot:drop,
//   loot:pickup, gear:equip, gear:unequip.

export function install(game) {
  const { bus, hud, input } = game;
  const api = {
    name: 'growth',
    placeholder: true,
    level: 1,
    xp: 0,
    xpNext: 20,
    points: 0,
    stats: { strength: 0, agility: 0, vitality: 0, focus: 0 },
    held: () => [],
    inventory: () => [],
    equipped: () => ({ weapon: null, charm: null, boots: null }),
    offer() {
      const cards = [
        { id: 'placeholder-a', name: 'A card', text: 'GROWTH fills the pool.' },
        { id: 'placeholder-b', name: 'B card', text: 'Three distinct offers.' },
        { id: 'placeholder-c', name: 'C card', text: 'One reroll per level.' },
      ];
      bus.emit('growth:offer', { cards, level: api.level });
      hud.panel({
        id: 'levelup',
        title: `Level ${api.level}: choose one`,
        className: 'tw-levelup-placeholder',
        pauses: true,
        render(body, h) {
          const row = document.createElement('div');
          row.className = 'tw-row';
          cards.forEach((c, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'tw-btn';
            b.textContent = `${i + 1}. ${c.name} — ${c.text}`;
            b.addEventListener('click', () => {
              bus.emit('growth:pick', { card: c, level: api.level });
              h.close('picked');
            });
            row.appendChild(b);
          });
          body.appendChild(row);
        },
      });
      return cards;
    },
    open(which) {
      hud.panel({
        id: which,
        title: which === 'inventory' ? 'Gear' : 'Character',
        render: (b) => (b.textContent = 'GROWTH builds this panel.'),
      });
    },
    update() {},
    dispose() {
      offs.forEach((f) => f());
    },
  };
  const offs = [
    bus.on('combat:down', ({ entity }) => {
      if (entity.kind !== 'foe') return;
      const amount = 10;
      api.xp += amount;
      bus.emit('xp:gain', { amount, reason: 'foe', total: api.xp });
      hud.popup(`+${amount} XP`, { at: entity, tone: 'xp', ms: 1200 });
      if (api.xp >= api.xpNext) {
        api.xp -= api.xpNext;
        api.level++;
        api.xpNext = Math.round(api.xpNext * 1.5);
        bus.emit('growth:level', { level: api.level });
        api.offer();
      }
    }),
    input.on('inventory', () => (hud.isOpen('inventory') ? hud.closePanel('inventory') : api.open('inventory'))),
    input.on('character', () => (hud.isOpen('character') ? hud.closePanel('character') : api.open('character'))),
  ];
  return api;
}
