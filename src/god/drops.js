// What a great one leaves behind (god game, fix round 1, item 9; DESIGN §51.9; the author: "the
// drops of the bosses cannot be taken up by the villagers, so change the drops"). `god.drops`.
//
// In a god game a fallen great one drops no glyph-shards (they were the stranger's). It leaves
// things the village can take up and use: a weapon (harder blows), a piece of armour (a tougher
// hide), a trophy (the village sees it: faith, renown), coin (into the finder's house purse), and a
// relic that holds a little of the god (it counts in their strength, and the god feels it: might).
// The nearest who fought it goes and picks each up (a walk: `entryFor`), or whoever comes by. What a
// person carries is on their card ("Carries"), and its strength goes into their body through
// prowess.apply. Never a child.
//
//   DROPS[bossId]         the things each leaves
//   onDefeated(p)         lay them on the ground where it fell
//   entryFor(npc)         the walk to a drop given to them
//   bonusOf(e)            { hp, atk, def } of what they carry
//   carriedBy(id)         [item]
//   update(dt)            pick-ups

import { Entity } from '../entities/entity.js';
import { BOSSES } from '../bosses/defs.js';
import { isMinor } from '../core/people.js';
import { shortName } from './names.js';

export const DROPS = Object.freeze({
  varek: [{ kind: 'weapon', name: "Varek's fire-axe", atk: 4 }, { kind: 'coin', name: 'the camp\'s strongbox', coin: 30 }, { kind: 'trophy', name: "Varek's eyepatch" }],
  greyjaw: [{ kind: 'armour', name: "Greyjaw's pelt cloak", def: 3, hp: 10 }, { kind: 'trophy', name: "Greyjaw's fang" }],
  mother_of_slimes: [{ kind: 'relic', name: 'a heart of green glass', power: 0.6 }, { kind: 'coin', name: 'coins from her belly', coin: 15 }],
  lakes_hum: [{ kind: 'armour', name: 'a coat of lake-scale', def: 3 }, { kind: 'relic', name: 'a humming pearl', power: 0.6 }],
  bone_warden: [{ kind: 'weapon', name: "the Warden's bone blade", atk: 5 }, { kind: 'armour', name: 'a ribbed bone breastplate', def: 4 }],
  hollow_stag: [{ kind: 'weapon', name: 'a frost-antler spear', atk: 5 }, { kind: 'trophy', name: 'the hollow crown of antlers' }],
  storm_echo: [{ kind: 'relic', name: 'the storm-bell clapper', power: 0.9 }, { kind: 'armour', name: 'a bell-bronze helm', def: 3, hp: 12 }],
  iron_shepherd: [{ kind: 'armour', name: "the Shepherd's iron plate", def: 6 }, { kind: 'weapon', name: 'an iron crook', atk: 5 }],
});
export const COLORS = { weapon: '#e8c070', armour: '#9fb8d8', trophy: '#f2e6c8', coin: '#ffd35a', relic: '#b48cff' };
export const TAKE_REACH = 22; // px
export const CLAIM_REACH = 360; // px: who may be given the walk to a drop

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

export class GreatDrop extends Entity {
  constructor(game, item, x, y) {
    super(game, { id: item.uid, x, y, solid: false, radius: 5 });
    this.type = 'drop';
    this.item = item;
    this.name = item.name;
  }
  get sortY() {
    return this.y - 1;
  }
  update(dt) {
    this.age = (this.age || 0) + dt;
  }
  hit(x, y) {
    return Math.abs(x - this.x) <= 8 && y >= this.y - 10 && y <= this.y + 4;
  }
  draw(ctx, ox, oy, time) {
    const x = Math.round(this.x - ox);
    const y = Math.round(this.y - oy);
    const c = COLORS[this.item.kind] || '#ffffff';
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin((time || 0) * 3);
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, y, 7, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#20180f';
    ctx.fillRect(x - 3, y - 6, 6, 5);
    ctx.fillStyle = c;
    ctx.fillRect(x - 2, y - 5, 4, 3);
  }
}

export class Drops {
  constructor(god) {
    this.god = god;
    this.game = god.game;
    this.ground = []; // items lying: { uid, boss, kind, name, x, y, for: id|null, day }
    this.carried = new Map(); // id -> [item]
    this.n = 0;
    this._listening = false;
    this.t = 0;
  }

  listen() {
    if (this._listening) return;
    this._listening = true;
    this.game.bus?.on?.('boss_defeated', (p) => safe(() => this.onDefeated(p)));
  }

  onDefeated(p) {
    const id = p?.id;
    const b = p?.boss || this.game.bosses?.get?.(id);
    if (!DROPS[id] || !b) return;
    const list = DROPS[id];
    const fighters = safe(() => this.god.great?.fightersOf?.(id), []) || [];
    list.forEach((d, i) => {
      const a = (i / list.length) * Math.PI * 2;
      const item = { ...d, uid: `god_drop_${++this.n}`, boss: id, x: b.x + Math.cos(a) * 16, y: b.y + Math.sin(a) * 10, for: null, day: this.game.clock?.day ?? 1 };
      this.ground.push(item);
      this.place(item);
    });
    this.assign(fighters);
    const text = `${BOSSES[id]?.name || id} left things behind ${BOSSES[id]?.yields ? 'where he yielded' : 'where it fell'}: ${list.map((d) => d.name).join(', ')}.`;
    this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: null, text, kind: 'drop' });
  }

  place(item) {
    if (this.game.entities?.get?.(item.uid)) return;
    safe(() => this.game.entities?.add?.(new GreatDrop(this.game, item, item.x, item.y)));
  }

  can(e) {
    return !!e && !e.removed && !e.dead && !e.downed && !e.species && !e.boss && !e.presence && !!(e.profile || e.id === 'lyra') && !isMinor(this.game, e);
  }

  // Each lying item to the nearest who fought for it (else anyone grown nearby).
  assign(preferred = []) {
    for (const item of this.ground) {
      const cur = item.for && this.game.entities.get(item.for);
      if (cur && this.can(cur)) continue;
      const pool = this.god.people().filter((e) => this.can(e) && Math.hypot(e.x - item.x, e.y - item.y) < CLAIM_REACH);
      pool.sort((x, y) => (preferred.includes(y.id) ? 1 : 0) - (preferred.includes(x.id) ? 1 : 0) || Math.hypot(x.x - item.x, x.y - item.y) - Math.hypot(y.x - item.x, y.y - item.y));
      item.for = pool[0]?.id || null;
      const e = pool[0];
      if (e?.r) e.r.key = null;
    }
  }

  // The walk to it (npc.currentEntry asks).
  entryFor(npc) {
    const item = this.ground.find((x) => x.for === npc.id);
    if (!item) return null;
    return { activity: 'hunt', at: npc.profile?.home, spot: { x: item.x, y: item.y + 4 }, face: { x: item.x, y: item.y }, vl: `god-drop-${item.uid}`, doing: `taking up ${item.name}` };
  }

  carriedBy(id) {
    return (this.carried.get(typeof id === 'string' ? id : id?.id) || []).slice();
  }

  bonusOf(e) {
    const out = { hp: 0, atk: 0, def: 0 };
    for (const it of this.carriedBy(e)) {
      out.atk += it.atk || 0;
      out.def += it.def || 0;
      out.hp += it.hp || 0;
    }
    return out;
  }

  relicPower(e) {
    return this.carriedBy(e).reduce((n, it) => n + (it.power || 0), 0);
  }

  take(e, item) {
    if (!this.can(e)) return false;
    this.ground = this.ground.filter((x) => x !== item);
    const ent = this.game.entities.get(item.uid);
    if (ent) {
      ent.removed = true;
      safe(() => this.game.entities.remove?.(ent));
    }
    const name = shortName(e);
    const kept = { ...item, by: e.id };
    delete kept.x;
    delete kept.y;
    delete kept.for;
    if (item.kind === 'coin') {
      const h = safe(() => this.god.households?.of?.(e.id), null);
      if (h) safe(() => this.god.households.deposit(h, item.coin || 0, 'a great one'));
    } else {
      const list = this.carried.get(e.id) || [];
      list.push(kept);
      this.carried.set(e.id, list);
    }
    if (item.kind === 'trophy') {
      this.god.faith?.add?.(e, 3, 'trophy');
      for (const o of this.god.people()) if (o !== e && this.god.faith?.can?.(o) && Math.hypot(o.x - e.x, o.y - e.y) < 200) this.god.faith.add(o, 2, 'trophy');
      this.god.levels?.gain?.(6, 'trophy');
    }
    if (item.kind === 'relic') this.god.levels?.addMight?.(10);
    safe(() => this.god.prowess?.apply?.(e));
    const text = item.kind === 'coin' ? `${name} took up ${item.name} (${item.coin} coin for the house).` : `${name} took up ${item.name}.`;
    this.god.log.push({ t: this.game.clock?.t ?? 0, day: this.game.clock?.day ?? 1, id: e.id, text, kind: 'drop' });
    safe(() => this.game.ui?.toast?.(text, 'good', { god: true }));
    safe(() => e.say?.(item.kind === 'relic' ? 'It hums. Like the stones.' : item.kind === 'weapon' ? 'This will do.' : 'Mine, now.', { kind: 'say' }));
    if (e.r) e.r.key = null;
    this.game.bus?.emit('god_drop_taken', { id: e.id, item: kept });
    return true;
  }

  update(dt) {
    this.t += dt;
    if (!this.ground.length || this.t - (this._at || 0) < 0.5) return;
    this._at = this.t;
    for (const item of this.ground.slice()) {
      const near = this.god.people().find((e) => this.can(e) && Math.hypot(e.x - item.x, e.y - (item.y + 4)) < TAKE_REACH && (!item.for || item.for === e.id || !this.game.entities.get(item.for)));
      if (near) this.take(near, item);
    }
    if (this.ground.some((x) => !x.for)) this.assign();
  }

  serialize() {
    return { n: this.n, ground: this.ground.map((x) => ({ ...x })), carried: [...this.carried].map(([id, list]) => ({ id, list: list.map((x) => ({ ...x })) })) };
  }

  deserialize(d) {
    this.ground = [];
    this.carried.clear();
    if (!d || typeof d !== 'object') return;
    this.n = Number(d.n) || 0;
    for (const x of Array.isArray(d.ground) ? d.ground : []) if (x?.uid && DROPS[x.boss] && Number.isFinite(x.x)) this.ground.push({ ...x });
    for (const c of Array.isArray(d.carried) ? d.carried : []) {
      if (!c?.id) continue;
      const e = this.game.entities?.get?.(c.id);
      if (e && isMinor(this.game, e)) continue;
      this.carried.set(c.id, (Array.isArray(c.list) ? c.list : []).filter((x) => x?.name));
    }
  }

  afterBegin() {
    for (const item of this.ground) this.place(item);
  }
}
