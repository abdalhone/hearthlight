// GROWTH's Ledger module (proto/DESIGN.md §10): the player's secret system. This is BASE's
// PLACEHOLDER: L opens and closes an empty window, so the key and the window seam exist. GROWTH
// replaces the body of this file (and adds files under proto/src/ledger/**) with the real thing
// (its own look in styles/ledger.css: dark parchment, ink that writes itself) and keeps the API.
//
//   install(game) -> ledger system:
//     update(dt, t)
//     stage                     0 = not yet woken, 1 Whispers, 2 Tallies, 3 Foresight, 4 Truth-sense
//     meter, meterMax           the hidden growth meter (tests; never shown as a number)
//     lines() -> [{ text, obsKey, foeId, at }]   what it has written (each line names the
//                               opponent-model observation it came from: DESIGN §10.2)
//     open() / close() / toggle() / isOpen()
//   It reads only: game.ai.learners(), game.ai.snapshot(id), the ai:* events, game.people.discord(id)
//   and person:discord, game.mods ('ledgerClarity', 'ledgerReach', 'foresightMs', 'truthSense').
//   Events: ledger:meter, ledger:stage, ledger:line, ledger:foresight, ledger:flicker,
//   ledger:open, ledger:close.

export function install(game) {
  const { bus, hud, input } = game;
  const api = {
    name: 'ledger',
    placeholder: true,
    stage: 0,
    meter: 0,
    meterMax: 100,
    lines: () => [],
    isOpen: () => hud.isOpen('ledger'),
    open() {
      hud.panel({
        id: 'ledger',
        title: 'The Ledger',
        className: 'tw-ledger-placeholder',
        onClose: () => bus.emit('ledger:close', {}),
        render: (b) => (b.textContent = 'Its pages are blank yet. (GROWTH writes the Ledger.)'),
      });
      bus.emit('ledger:open', {});
    },
    close: () => hud.closePanel('ledger'),
    toggle: () => (api.isOpen() ? api.close() : api.open()),
    update() {},
    dispose() {
      off();
    },
  };
  const off = input.on('ledger', () => api.toggle());
  return api;
}
