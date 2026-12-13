// The god's presence (DESIGN §43.1). game.player stays an object because hundreds of systems
// read it, but in a god game it is no body: hidden, never drawn, never solid, of no side
// (a faction no one is hostile to), never harmed (combat.canHarm asks `presence`), never a
// companion, and it does nothing on its own (its update only keeps the clock of its age).
// It sits at the shrine where the god woke.

export const PRESENCE_FACTION = 'presence';

export function makePresence(game) {
  const p = game?.player;
  if (!p) return null;
  p.presence = true;
  p.hidden = true;
  p.solid = false;
  p.faction = PRESENCE_FACTION;
  p.name = 'the presence';
  p.moveIntent = { x: 0, y: 0 };
  p.light = null;
  p.hp = p.maxHp;
  p.invuln = 1e9;
  // No body, no hands: nothing to walk, swing, weave, hunger or bleed.
  p.update = function presenceUpdate(dt) {
    this.age += dt;
    this.moveIntent.x = 0;
    this.moveIntent.y = 0;
    this.hp = this.maxHp;
    this.dead = false;
    this.downed = false;
  };
  p.draw = () => {};
  p.drawShadow = () => {};
  p.getLight = () => null;
  p.canInteract = () => false;
  return p;
}

export function isPresence(e) {
  return !!e && !!e.presence;
}
