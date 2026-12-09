// The eight boss powers (round 17): a boss whose soul you take gives you its own way of fighting,
// one move each, used with Z (or a click on its slot by the hotbar). Free of mana, on a cooldown.
// Each hits as hard as the better of your sword and your Weave (`powerOf`), so a sword build and
// a weaver both carry it. Every one has a wind-up you see, a mark on the ground, and a sound.
//
// power: { id, boss, name, cd (seconds), text, color, use(fx, P, aim) -> true when it went off }
// fx is the SoulTake runtime (src/bosses/soul_take.js): its zones, minions and helpers are the
// level cards' (src/cards/effects.js), so a power looks and lands like the rest of the game.

export const SOUL_BOOSTS = Object.freeze({
  varek: { add: { maxHp: 20, atk: 2 }, words: '+20 health, +2 sword' },
  greyjaw: { add: { atk: 2, speed: 5 }, words: '+2 sword, +5 speed' },
  mother_of_slimes: { add: { maxHp: 30, hpRegen: 0.3 }, words: '+30 health, +0.3 health a second' },
  lakes_hum: { add: { maxMana: 25, manaRegen: 0.15 }, words: '+25 mana, +15% mana regen' },
  bone_warden: { add: { def: 2, resist: 0.06 }, words: '+2 armour, +6% status resistance' },
  hollow_stag: { add: { speed: 5, dodge: 0.03 }, words: '+5 speed, +3% dodge chance' },
  storm_echo: { add: { spellPower: 0.15, castSpeed: 0.06 }, words: '+15% weave power, +6% cast speed' },
  iron_shepherd: { add: { def: 3, maxHp: 25 }, words: '+3 armour, +25 health' },
});

export const POWERS = {
  varek: {
    id: 'varek_slam',
    boss: 'varek',
    name: 'Fire-Axe Slam',
    cd: 8,
    color: '#ff8a3d',
    text: 'Raise his burning axe and bring it down: a ring of fire 40 px wide that throws foes back and sets them burning.',
    use(fx, P) {
      const x = P.x + (P.facing?.x ?? 0) * 12;
      const y = P.y + (P.facing?.y ?? 1) * 12;
      fx.windup(P, 0.35, x, y, 40, this.color, () => {
        for (const e of fx.cardFx.foesNear(x, y, 40)) {
          fx.cardFx.hit(e, fx.powerOf() * 2.2, { kind: 'magic', magic: true, damageType: 'fire', knockback: 240, heavy: true });
          fx.cardFx.status(e, 'burning');
        }
        fx.cardFx.zone('nova', x, y, 40, 0.5, { color: this.color });
        fx.cardFx.zone('firering', x, y, 30, 2, { color: this.color, tick: 0.5 });
        fx.cardFx.sfx('card_burst', x, y, { pitch: 0.8 });
        fx.cardFx.flash(x, y - 8, 90, this.color, 1, 0.4);
      });
      return true;
    },
  },
  greyjaw: {
    id: 'greyjaw_pack',
    boss: 'greyjaw',
    name: 'Pack Howl',
    cd: 20,
    color: '#9fb4d8',
    text: 'Howl, and three grey wolf-shades come out of the dark to hunt beside you for 8 s.',
    use(fx, P) {
      fx.cardFx.zone('howl', P.x, P.y, 60, 0.6, { color: this.color });
      fx.cardFx.sfx('card_burst', P.x, P.y, { pitch: 0.55 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        fx.cardFx.minion('wolf', P.x + Math.cos(a) * 16, P.y + Math.sin(a) * 10, { life: 8, dmg: fx.powerOf() * 0.9, bites: 99, speed: 150, gap: 1 });
      }
      return true;
    },
  },
  mother_of_slimes: {
    id: 'mother_leap',
    boss: 'mother_of_slimes',
    name: 'Brood Leap',
    cd: 10,
    color: '#e46aa0',
    text: 'Leap to where you aim (up to 90 px; walls stop you) and land in a splash of her poison 36 px wide.',
    use(fx, P, aim) {
      const fxx = P.facing?.x ?? 0;
      const fyy = P.facing?.y ?? 1;
      let tx = aim && Number.isFinite(aim.x) ? aim.x : P.x + fxx * 90;
      let ty = aim && Number.isFinite(aim.y) ? aim.y : P.y + fyy * 90;
      const d = Math.hypot(tx - P.x, ty - P.y);
      if (d > 90) {
        tx = P.x + ((tx - P.x) / d) * 90;
        ty = P.y + ((ty - P.y) / d) * 90;
      }
      fx.cardFx.zone('glob', P.x, P.y, 36, 0.45, { x2: tx, y2: ty, color: this.color });
      fx.leap(P, tx, ty, 0.45, () => {
        for (const e of fx.cardFx.foesNear(P.x, P.y, 36)) {
          fx.cardFx.hit(e, fx.powerOf() * 1.8, { kind: 'magic', magic: true, damageType: 'poison', knockback: 160, heavy: true });
          fx.cardFx.status(e, 'poisoned');
        }
        fx.cardFx.zone('puddle', P.x, P.y, 36, 2, { color: '#9ee05a' });
        fx.cardFx.zone('nova', P.x, P.y, 36, 0.4, { color: this.color });
        fx.cardFx.puff('splash', P.x, P.y, { count: 16, colors: ['#e46aa0', '#9ee05a'] });
        fx.cardFx.sfx('splash', P.x, P.y, { pitch: 0.7 });
      });
      return true;
    },
  },
  lakes_hum: {
    id: 'lake_wave',
    boss: 'lakes_hum',
    name: 'Tidal Wave',
    cd: 9,
    color: '#6fc8ff',
    text: 'A wave rolls out ahead of you for 120 px: it hits all it meets, soaks them and pushes them back.',
    use(fx, P) {
      const fxx = P.facing?.x ?? 0;
      const fyy = P.facing?.y ?? 1;
      const hit = new Set();
      fx.cardFx.zone('crack', P.x, P.y, 120, 0.6, { a: Math.atan2(fyy, fxx), color: this.color, seed: 7 });
      fx.cardFx.sfx('splash', P.x, P.y, { pitch: 0.6, volume: 1 });
      for (let i = 1; i <= 5; i++) {
        fx.cardFx.after(0.07 * i, () => {
          const cx = P.x + fxx * 24 * i;
          const cy = P.y + fyy * 24 * i;
          fx.cardFx.puff('splash', cx, cy, { count: 8 });
          for (const e of fx.cardFx.foesNear(cx, cy, 24)) {
            if (hit.has(e)) continue;
            hit.add(e);
            fx.cardFx.hit(e, fx.powerOf() * 1.6, { kind: 'magic', magic: true, damageType: 'water', knockback: 300, dirX: fxx, dirY: fyy });
            fx.cardFx.status(e, 'soaked');
          }
        });
      }
      return true;
    },
  },
  bone_warden: {
    id: 'warden_shield',
    boss: 'bone_warden',
    name: 'Gravelight Shield',
    cd: 18,
    color: '#7fb2ff',
    text: 'Raise his shield of gravelight for 6 s: it takes harm meant for you (40, and 3 more each level) and throws arrows and bolts back at whoever loosed them.',
    use(fx, P) {
      const amount = 40 + 3 * Math.max(1, P.level || 1);
      // Its own shield, gone after 6 s (the Woven Guard card's keeps its own count).
      fx.cardFx.tempShield = amount;
      fx.cardFx.tempUntil = fx.cardFx.t + 6;
      fx.shieldUntil = fx.t + 6;
      fx.cardFx.zone('iron', P.x, P.y, 16, 6, { follow: true, color: this.color });
      fx.cardFx.sfx('card_shield', P.x, P.y, { pitch: 0.7 });
      return true;
    },
  },
  hollow_stag: {
    id: 'stag_charge',
    boss: 'hollow_stag',
    name: 'Rime Charge',
    cd: 9,
    color: '#9fe3ff',
    text: 'Lower the antlers and charge 110 px: every foe in the way is thrown into the air and chilled, and rime is left behind.',
    use(fx, P) {
      const fxx = P.facing?.x ?? 0;
      const fyy = P.facing?.y ?? 1;
      const hit = new Set();
      fx.dash(P, fxx, fyy, 110, 0.3, () => {
        for (const e of fx.cardFx.foesNear(P.x, P.y, 16, false)) {
          if (hit.has(e)) continue;
          hit.add(e);
          fx.cardFx.hit(e, fx.powerOf() * 1.7, { kind: 'magic', magic: true, damageType: 'frost', knockback: 260, launch: 110, dirX: fxx, dirY: fyy });
          fx.cardFx.status(e, 'chilled');
        }
        fx.cardFx.zone('frost', P.x, P.y, 9, 2.5, { color: '#bfefff', tick: 0 });
      });
      fx.cardFx.sfx('card_blink', P.x, P.y, { pitch: 0.6 });
      return true;
    },
  },
  storm_echo: {
    id: 'storm_bells',
    boss: 'storm_echo',
    name: 'Bell Stroke',
    cd: 14,
    color: '#ffe45c',
    text: 'Ring the storm-bell: five strokes of lightning fall on the foes around you (110 px), one after another.',
    use(fx, P) {
      fx.cardFx.zone('hum', P.x, P.y, 110, 0.8, { color: this.color });
      fx.cardFx.sfx('bell', P.x, P.y, { pitch: 1.6, volume: 0.6 });
      for (let i = 0; i < 5; i++) {
        fx.cardFx.after(0.18 + i * 0.22, () => {
          const list = fx.cardFx.foesNear(P.x, P.y, 110);
          if (!list.length) return;
          const e = list[i % list.length];
          fx.cardFx.hit(e, fx.powerOf() * 1.4, { kind: 'magic', magic: true, damageType: 'storm', knockback: 60, heavy: true });
          fx.cardFx.status(e, 'shocked');
          fx.cardFx.zone('lightning', e.x, e.y, 10, 0.3, { color: this.color });
          fx.cardFx.flash(e.x, e.y - 20, 80, this.color, 1, 0.2);
          fx.cardFx.sfx('bolt_hit', e.x, e.y, { pitch: 0.6 });
        });
      }
      return true;
    },
  },
  iron_shepherd: {
    id: 'shepherd_sweep',
    boss: 'iron_shepherd',
    name: 'Iron Sweep',
    cd: 10,
    color: '#b8c8dc',
    text: 'Sweep his halberd all the way round, 44 px out: a heavy blow that throws foes back, and nothing staggers you for 1.5 s after.',
    use(fx, P) {
      fx.windup(P, 0.3, P.x, P.y, 44, this.color, () => {
        for (const e of fx.cardFx.foesNear(P.x, P.y, 44)) fx.cardFx.hit(e, fx.powerOf() * 2.5, { knockback: 320, heavy: true });
        fx.cardFx.zone('whirl', P.x, P.y, 44, 0.35, { color: this.color });
        fx.cardFx.sfx('swing', P.x, P.y, { pitch: 0.5, volume: 1 });
        fx.cardFx.sfx('card_crack', P.x, P.y, { pitch: 0.7 });
        fx.unshakableUntil = fx.t + 1.5;
      });
      return true;
    },
  },
};

export const POWER_BY_ID = Object.freeze(Object.fromEntries(Object.values(POWERS).map((p) => [p.id, p])));
