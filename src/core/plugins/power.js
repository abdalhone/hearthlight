// Plugin slot for round 17's power builder (DESIGN §42): the level-up cards (game.cards,
// src/cards/cards.js; what they do: game.cardFx, src/cards/effects.js; on screen:
// src/ui/cards_view.js) and the boss souls (game.soulTake, src/bosses/soul_take.js).
// Saved as plugins.cards and plugins.souls. A save without plugins.cards (save version 1)
// owes one card pick for each level past the first (game.js deserialize).

import { Cards } from '../../cards/cards.js';
import { CardFx, setMinionPainter } from '../../cards/effects.js';
import { CardsView } from '../../ui/cards_view.js';
import { SoulTake } from '../../bosses/soul_take.js';

function ensure(game) {
  if (!game) return null;
  // A new game deals from its own seed (tester #9: every game opened on the same three); a save
  // brings its own back (Cards.deserialize).
  if (!(game.cards instanceof Cards)) game.cards = new Cards(game, { seed: ((Date.now() ^ Math.floor(Math.random() * 2 ** 31)) >>> 0) || 1717 });
  if (!(game.cardFx instanceof CardFx)) game.cardFx = new CardFx(game, game.cards);
  if (!(game.soulTake instanceof SoulTake)) game.soulTake = new SoulTake(game);
  return game.cards;
}

// Everything the cards and souls need on any game (the real one or a test's): idempotent.
export function installPower(game, { view = true } = {}) {
  ensure(game);
  game.cardFx.install();
  game.soulTake.install();
  if (!game._cardsLevelHook) {
    game._cardsLevelHook = true;
    game.bus?.on?.('level_up', (p) => {
      if (p?.entity && p.entity === game.player) game.cards.queueLevel(p.level);
    });
  }
  if (view && typeof document !== 'undefined' && game.ui?.root) {
    if (!game.cardsView) game.cardsView = new CardsView(game);
    game.soulTake.mountView?.();
    import('../../art/characters_art.js').then((m) => setMinionPainter(m.drawCharacter)).catch(() => {});
  }
  return game.cards;
}

export const cardsPlugin = {
  id: 'cards',
  name: 'Level-up cards',
  description: 'One card of three on every level (round 17).',
  install(ctx) {
    ensure(ctx?.game);
  },
  update(dt, ctx) {
    const g = ctx?.game;
    g?.cardFx?.update?.(dt);
    g?.soulTake?.update?.(dt);
    g?.cardsView?.wrapCharacter?.();
  },
  serialize(ctx) {
    return ctx?.game?.cards?.serialize?.() ?? null;
  },
  deserialize(d, ctx) {
    const g = ctx?.game;
    ensure(g)?.deserialize?.(d, { level: g?.player?.level || 1 });
  },
};

export const soulsPlugin = {
  id: 'souls',
  name: 'Boss souls',
  description: 'A boss under 15% can have its soul taken (round 17).',
  serialize(ctx) {
    return ctx?.game?.soulTake?.serialize?.() ?? null;
  },
  deserialize(d, ctx) {
    ensure(ctx?.game);
    ctx?.game?.soulTake?.deserialize?.(d);
  },
};

export default [cardsPlugin, soulsPlugin, installPower];
