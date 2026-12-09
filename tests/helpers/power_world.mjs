// Round 17 test world: the stats sim's game (real stat pipeline, combat, the Weave, the bosses)
// with a real Player in place of its bare actor, the cards and the souls installed (no view).
import { makeGame as simGame, step as simStep } from '../../scripts/stats_sim.mjs';
import { Player } from '../../src/entities/player.js';
import { installPower } from '../../src/core/plugins/power.js';
import { spawnCreature } from '../../src/entities/monsters.js';

export function fakeInput() {
  const pressed = new Set();
  return {
    move: { x: 0, y: 0 },
    enabled: true,
    moveVector() {
      return this.move;
    },
    pressed: (a) => pressed.has(a),
    down: () => false,
    press: (a) => pressed.add(a),
    uiPressed: () => false,
    consume() {},
    endFrame: () => pressed.clear(),
    mouseAiming: () => false,
  };
}

export function makeWorld({ level = 5, bosses = true, x = 2400, y = 1700 } = {}) {
  const g = simGame({ level, bosses });
  const old = g.player;
  const P = new Player(g, { x, y });
  P.level = old.level;
  old.removed = true;
  g.entities.list = g.entities.list.filter((e) => e !== old);
  g.entities.byId?.delete?.('player');
  g.player = P;
  g.entities.add(P);
  g.input = fakeInput();
  g.stats.refresh(P);
  P.hp = P.maxHp;
  installPower(g, { view: false });
  return g;
}

export function step(g, seconds = 0.1, dt = 1 / 30) {
  const n = Math.max(1, Math.round(seconds / dt));
  for (let i = 0; i < n; i++) {
    simStep(g, dt);
    g.cardFx?.update?.(dt);
    g.soulTake?.update?.(dt);
    g.input?.endFrame?.();
  }
}

export function foe(g, species = 'bandit', dx = 14, dy = 0) {
  const P = g.player;
  const c = spawnCreature(g, species, P.x + dx, P.y + dy);
  c.aggroRadius = 0;
  c.controller = { update() {} };
  return c;
}

export function give(g, id, rank = 1) {
  g.cards.held.set(id, rank);
}
