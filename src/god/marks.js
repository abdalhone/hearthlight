// The mark of a gift (god game, step 1; DESIGN §43.3): a ring of the power's color under an
// empowered person's feet, a small rune of light above their head, and a glow the night
// shows. Everyone sees it (people in the world as well as the god); the bigger the share,
// the brighter and wider. Two layer entities: one under everyone, one over everyone.

import { Entity } from '../entities/entity.js';
import { POWERS, powerOf } from './powers.js';

function each(game, fn) {
  const god = game.god;
  if (!god?.active) return;
  for (const [id, gift] of god.gifts) {
    const e = game.entities.get(id);
    if (!e || e.removed || e.dead || e.hidden || e.carriedBy) continue;
    fn(e, gift, powerOf(gift.power));
  }
}

export class GiftMarksUnder extends Entity {
  constructor(game) {
    super(game, { id: 'god_marks_under', solid: false });
    this.type = 'layer';
  }

  update(dt) {
    this.age += dt;
    const c = this.game.camera;
    if (c) {
      this.x = c.x + c.vw / 2;
      this.y = c.y + c.vh / 2;
    }
  }

  get sortY() {
    return -1e9;
  }

  draw(ctx, ox, oy, time) {
    each(this.game, (e, gift, p) => {
      const k = gift.share / 100;
      const pulse = 0.5 + 0.5 * Math.sin(time * 3 + e.x * 0.01);
      const rx = 7 + 5 * k + pulse;
      const ry = Math.max(2, rx * 0.4);
      ctx.globalAlpha = 0.35 + 0.35 * k + 0.15 * pulse;
      ctx.strokeStyle = p?.color || '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(Math.round(e.x - ox), Math.round(e.y - oy), rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
}

export class GiftMarksOver extends Entity {
  constructor(game) {
    super(game, { id: 'god_marks_over', solid: false });
    this.type = 'layer';
  }

  update(dt) {
    this.age += dt;
    const c = this.game.camera;
    if (c) {
      this.x = c.x + c.vw / 2;
      this.y = c.y + c.vh / 2;
    }
  }

  get sortY() {
    return 1e9;
  }

  draw(ctx, ox, oy, time) {
    each(this.game, (e, gift, p) => {
      if (e.state === 'sleep') return;
      const k = gift.share / 100;
      const bob = Math.round(Math.sin(time * 2.4 + e.y * 0.02) * 1.5);
      const x = Math.round(e.x - ox);
      const y = Math.round(e.y - oy) - 30 + bob;
      ctx.globalAlpha = 0.55 + 0.45 * k;
      ctx.fillStyle = p?.color || '#ffffff';
      // A small diamond rune; bigger shares get a second, wider one.
      ctx.fillRect(x - 1, y - 2, 2, 1);
      ctx.fillRect(x - 2, y - 1, 4, 2);
      ctx.fillRect(x - 1, y + 1, 2, 1);
      if (gift.share >= 25) {
        ctx.globalAlpha *= 0.6;
        ctx.fillRect(x - 4, y, 1, 1);
        ctx.fillRect(x + 3, y, 1, 1);
      }
    });
    ctx.globalAlpha = 1;
  }

  getLight() {
    const out = [];
    each(this.game, (e, gift, p) => {
      const k = gift.share / 100;
      out.push({ x: e.x, y: e.y - 10, r: 18 + 26 * k, color: p?.color || '#ffffff', intensity: 0.35 + 0.45 * k, flicker: 0.04, glow: 0.9 });
    });
    return out;
  }
}

export function installMarks(game) {
  if (!game.entities.get('god_marks_under')) game.entities.add(new GiftMarksUnder(game));
  if (!game.entities.get('god_marks_over')) game.entities.add(new GiftMarksOver(game));
}
