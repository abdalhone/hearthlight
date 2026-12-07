// GROWTH (proto/DESIGN.md §9): the three ways to get stronger. XP from facts and levels with stat
// points (C), a 1-of-3 pick on every level-up (pauses; one reroll per level), and loot: gear that
// drops from foes and chests, an inventory and three gear slots (I). Everything reaches combat and
// the Ledger only as game.mods sources: 'stat:*', 'card:*', 'gear:*'.
//
//   install(game) -> growth system:
//     update(dt, t) / render() / dispose()
//     level, xp, xpNext, points            read-only numbers (the HUD corner, tests)
//     stats -> { strength, agility, vitality, focus }   points spent (C panel)
//     held() -> [{ id, name, kind, rarity, level, max, text }]   picked cards
//     offer() -> cards[]                   open the 1-of-3 pick now (pauses: reason 'panel:levelup')
//     pick(id) / reroll()                  as the keys 1/2/3 and R do
//     spend(stat) / unspend(stat)          as the C panel's + and − do
//     inventory() -> items[], equipped() -> { weapon, charm, boots }
//     equip(itemId) / unequip(slot) / drop(kind, at) -> the item dropped (or null)
//     open('character' | 'inventory')      the C and I panels
//     test                                 tests and checks only: xp(n), give(item|kind), core
//   XP comes only from facts it listens to (DESIGN §9.1). Events: xp:gain, growth:level,
//   growth:offer, growth:pick, growth:stats, loot:drop, loot:pickup, gear:equip, gear:unequip.

import { createGrowth } from './core.js';
import { XP, CARD_BY_ID, GEAR, STAT_NAMES } from './data.js';
import { renderCorner, renderPick, renderCharacter, renderGear, iconCanvas } from './panels.js';

const RARITY_COLOR = { plain: '#d9d2c0', fine: '#7fc8ff', rare: '#ffcf5a' };

export function install(game) {
  const { bus, hud, input, mods } = game;
  const P = () => game.player?.id || 'player';
  const ledgerStage = () => game.ledger?.stage || 0;
  const g = createGrowth({ rng: game.rng?.fork ? game.rng.fork('growth') : game.rng, ledgerStage });
  const offs = [];
  const on = (n, fn) => offs.push(bus.on(n, fn));
  let outadapts = 0;
  const beaten = new Set();
  const spentNow = Object.fromEntries(STAT_NAMES.map((n) => [n, 0]));
  let selected = null;
  let disposed = false;

  // ---- game.mods: the one channel to combat and the Ledger ----
  function applyMods() {
    for (const [source, m] of Object.entries(g.sources())) {
      if (m) mods.set(P(), source, m);
      else mods.clear(P(), source);
    }
  }

  // ---- XP from facts ----
  function award(amount, reason, at = null) {
    if (disposed || !(amount > 0)) return;
    const a = Math.round(amount * mods.value(P(), 'xpGain', 1));
    const r = g.gainXp(a);
    if (!r.amount) return;
    bus.emit('xp:gain', { amount: r.amount, reason, total: g.total, at: game.time ?? 0 });
    hud.popup(`+${r.amount} XP`, { at: at || game.player, tone: 'xp', ms: 1300 });
    for (let i = 0; i < r.levels; i++) bus.emit('growth:level', { level: g.level - r.levels + 1 + i, points: g.points });
    if (r.levels) {
      hud.toast(`Level ${g.level}`, { tone: 'xp', ms: 1800 });
      game.player && (game.player.fx.flash = 0.8);
      // the pick pauses the game, so it opens cleanly: at once when calm, else at the next lull
      // of the fight (no blow winding up or landing near you, you not mid-swing or mid-roll, no
      // cut-in running). Meanwhile the corner's "Level up" chip opens it at any time.
      if (hud.isOpen('levelup')) drawPick(); // the open card shows how many more wait
      else if (calm()) api.offer();
      else pickWaits = true;
    }
    corner();
  }

  // A lull: nothing is mid-blow near the player, nothing struck in the last moment.
  let pickWaits = false;
  let lastBlowAt = -1e9;
  // `beat`: after a pick, a short breath of play before the next waiting pick opens (two
  // level-ups back to back never open one card right on top of the other)
  const LULL = { near: 8, after: 0.9, afterCut: 0.6, beat: 0.8, ledger: 2.2 };
  let lastCutAt = -1e9;
  let pickBeatUntil = -1e9;
  function calm() {
    const p = game.player;
    if (!p) return true;
    // you are down: the "You fell" card comes first; the pick waits until you are up again
    if (p.alive === false) return false;
    const t = game.time ?? 0;
    if (t < pickBeatUntil) return false;
    // a cut-in, and the moment after it: what the cut-in led to (the hook's card) comes first
    if (game.rig?.cutting || t - lastCutAt < LULL.afterCut) return false;
    if (p.busy && p.busy.kind !== 'block') return false;
    if (t - lastBlowAt < LULL.after) return false;
    for (const e of game.entities?.all?.() || []) {
      if (e === p || !e.alive || e.removed || e.team === p.team) continue;
      if (!e.busy?.kind?.startsWith?.('attack:')) continue;
      if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < LULL.near) return false;
    }
    return true;
  }
  on('camera:cutout', () => (lastCutAt = game.time ?? 0));
  // the Ledger's moment (its awakening, a stage-up: ink over the screen, its window opening) is a
  // cut-in of its own: the pick waits until it has played
  on('ledger:stage', () => (lastCutAt = Math.max(lastCutAt, (game.time ?? 0) + LULL.ledger)));
  on('combat:windup', ({ attacker } = {}) => {
    const p = game.player;
    if (attacker && p && (attacker === p || Math.hypot(attacker.pos.x - p.pos.x, attacker.pos.z - p.pos.z) < LULL.near)) lastBlowAt = game.time ?? 0;
  });
  on('combat:hit', ({ attacker, target } = {}) => {
    const p = game.player;
    if (p && (attacker === p || target === p)) lastBlowAt = game.time ?? 0;
  });
  const isPlayer = (e) => !!e && (e.kind === 'player' || e.id === P());
  const isLearner = (e) => {
    try {
      return !!e && (game.ai?.learners?.() || []).includes(e.id);
    } catch {
      return false;
    }
  };

  on('combat:down', ({ entity, by } = {}) => {
    if (!entity || entity.kind === 'player' || entity.kind === 'ally') return;
    // your blows, or your ally's at your side (the hunter's): yours to learn from
    if (by && !isPlayer(by) && by.team !== 'player') return;
    if (entity.kind !== 'foe' && entity.kind !== 'person') return;
    const learner = isLearner(entity) || entity.data?.ai?.kind === 'goblin';
    let amount = XP.foe;
    // the first learning foe beaten this run is the big one; again (it came back) is less. A
    // goblin that fled you and came back has not been beaten yet: its first defeat counts full.
    if (learner) amount = beaten.size > 0 ? XP.learnerAgain : XP.learner;
    if (entity.kind === 'person') amount = XP.foe * 2;
    if (learner) beaten.add(entity.id);
    award(amount, learner ? 'learner' : entity.kind, entity);
    const kind = learner ? 'learner' : entity.kind === 'person' ? 'person' : 'foe';
    api.drop(kind, entity.pos);
  });
  on('combat:spare', ({ entity } = {}) => award(XP.spare, 'spare', entity));
  on('ai:outadapted', () => {
    if (outadapts >= XP.outadaptedCap) return;
    outadapts++;
    award(XP.outadapted, 'outadapted');
  });
  on('ai:habit', () => award(XP.habit, 'habit'));
  on('foe:escaped', ({ foe } = {}) => foe && isLearner(foe) && award(XP.escaped, 'escaped'));
  on('story:deed', ({ kind } = {}) => award(XP.deed[kind] || 0, `deed:${kind}`));

  // ---- the pick ----
  let pickHandle = null;
  function drawPick() {
    const offer = g.offer();
    if (!offer || !pickHandle?.body) return;
    pickHandle.setTitle(`Level ${offer.level}: choose one`);
    renderPick(pickHandle.body, offer, { waiting: Math.max(0, g.pending - 1), onPick: (id) => api.pick(id), onReroll: () => api.reroll() });
  }

  // ---- panels ----
  function corner() {
    if (disposed) return;
    try {
      renderCorner(hud.slot('corner'), g, { onLevelUp: () => api.offer(), onCharacter: () => api.open('character') });
    } catch {
      /* a fake HUD without the DOM */
    }
  }
  let charHandle = null;
  let gearHandle = null;
  function drawCharacter() {
    if (!charHandle?.body) return;
    renderCharacter(charHandle.body, g, {
      spentNow,
      held: api.held(),
      summary: mods.summary(P()),
      ledgerAwake: ledgerStage() >= 1,
      onSpend: (s) => api.spend(s),
      onUnspend: (s) => api.unspend(s),
    });
  }
  function drawGear() {
    if (!gearHandle?.body) return;
    renderGear(gearHandle.body, g, {
      selected,
      onSelect: (id) => {
        selected = id;
        drawGear();
      },
      onEquip: (id) => api.equip(id),
      onUnequip: (slot) => api.unequip(slot),
      onDiscard: (id) => {
        const it = g.discard(id);
        if (it) {
          selected = null;
          drawGear();
        }
      },
    });
  }
  function redrawPanels() {
    drawCharacter();
    drawGear();
    corner();
  }

  // ---- loot on the ground ----
  const ground = []; // { entity, item, sprite, t }
  const group = game.three?.THREE ? new game.three.THREE.Group() : null;
  if (group) {
    group.name = 'growth:loot';
    game.three.scene?.add(group);
  }
  function spriteFor(item) {
    if (!group || typeof document === 'undefined') return null;
    const { THREE } = game.three;
    const src = iconCanvas(item.icon);
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    x.fillStyle = RARITY_COLOR[item.rarity];
    x.globalAlpha = 0.35;
    x.beginPath();
    x.arc(12, 12, 11, 0, Math.PI * 2);
    x.fill();
    x.globalAlpha = 1;
    if (src) x.drawImage(src, 4, 4);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.scale.set(0.62, 0.62, 1);
    group.add(s);
    return s;
  }
  function place(item, at) {
    const pos = { x: (at?.x ?? 0) + (game.rng ? game.rng.range(-0.4, 0.4) : 0), z: (at?.z ?? 0) + (game.rng ? game.rng.range(-0.4, 0.4) : 0) };
    const e = game.entities?.add({ kind: 'pickup', name: item.name, pos, solid: false, radius: 0.2, speed: 0, data: { growth: { item } } });
    const rec = { entity: e, item, sprite: spriteFor(item), t: 0, pos };
    ground.push(rec);
    bus.emit('loot:drop', { item, at: { x: pos.x, z: pos.z } });
    return rec;
  }
  function pickUp(rec) {
    if (!g.addItem(rec.item)) {
      hud.toast('Your bag is full (I to drop something)', { tone: 'warn' });
      return false;
    }
    const i = ground.indexOf(rec);
    if (i >= 0) ground.splice(i, 1);
    if (rec.sprite) {
      group.remove(rec.sprite);
      rec.sprite.material.map?.dispose();
      rec.sprite.material.dispose();
    }
    if (rec.entity) game.entities?.remove(rec.entity);
    bus.emit('loot:pickup', { item: rec.item });
    hud.popup(rec.item.name, { at: game.player, tone: 'loot', ms: 1400 });
    // an empty slot: wear it at once, so better gear feels better at once
    if (!g.slots[rec.item.slot]) api.equip(rec.item.id);
    else hud.toast(`${rec.item.name} is in your bag (I)`, { tone: 'loot', ms: 2200 });
    redrawPanels();
    return true;
  }

  // ---- chests: the world's chest spots ----
  const chests = [];
  for (const [i, at] of (game.world?.spawns?.chest || []).entries()) {
    let prop = null;
    try {
      prop = game.world.addProp?.('chest', at) || null;
    } catch {
      prop = null;
    }
    chests.push({ id: `chest-${i}`, at: { x: at.x, z: at.z }, prop, opened: false, mesh: prop ? null : chestMesh(at) });
  }
  function chestMesh(at) {
    if (!group) return null;
    const { THREE } = game.three;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.6), new THREE.MeshLambertMaterial({ color: 0x7a5232, flatShading: true }));
    m.position.set(at.x, (game.world.groundAt?.(at.x, at.z) || 0) + 0.25, at.z);
    m.rotation.y = at.facing || 0;
    group.add(m);
    return m;
  }
  function openChest(c) {
    if (c.opened) return;
    c.opened = true;
    try {
      c.prop?.open?.();
    } catch {
      /* the world's prop */
    }
    if (c.mesh) c.mesh.material.color.setHex(0x4a3220);
    api.drop('chest', c.at, { force: true });
  }

  // ---- the API ----
  const api = {
    name: 'growth',
    get level() {
      return g.level;
    },
    get xp() {
      return g.xp;
    },
    get xpNext() {
      return g.xpNext;
    },
    get points() {
      return g.points;
    },
    get stats() {
      return { ...g.stats };
    },
    get pending() {
      return g.pending;
    },
    get total() {
      return g.total;
    },
    held: () => [...g.held.entries()].map(([id, level]) => ({ ...CARD_BY_ID[id], mods: undefined, level })),
    inventory: () => g.bag.slice(),
    equipped: () => ({ ...g.slots }),
    offer() {
      const offer = g.offer();
      if (!offer) return [];
      if (!hud.isOpen('levelup')) {
        pickHandle = hud.panel({
          id: 'levelup',
          title: `Level ${offer.level}: choose one`,
          className: 'tw-levelup',
          pauses: true,
          onClose: (reason) => {
            pickHandle = null;
            if (reason !== 'picked' && reason !== 'reset') corner(); // the pick waits: the chip reopens it
          },
          render: (body, h) => {
            pickHandle = h;
          },
        });
        bus.emit('growth:offer', { cards: offer.cards.slice(), level: offer.level, rerolled: offer.rerolled });
      }
      drawPick();
      return offer.cards.slice();
    },
    reroll() {
      const r = g.reroll();
      if (!r) return false;
      bus.emit('growth:offer', { cards: r.cards.slice(), level: r.level, rerolled: true });
      drawPick();
      return r.cards.slice();
    },
    pick(id) {
      const r = g.pick(id);
      if (!r) return null;
      const def = CARD_BY_ID[id];
      applyMods();
      if (def.kind === 'ledger') game.ledger?.applyCard?.({ id, level: r.card.level });
      bus.emit('growth:pick', { card: r.card, level: r.level });
      hud.toast(`${def.name}${def.max > 1 ? ` ${r.card.level}` : ''}`, { tone: def.kind === 'ledger' ? 'ledger' : 'reward', ms: 2000 });
      hud.closePanel('levelup', 'picked');
      // another pick waits: it opens after a short beat of play, at a lull (DESIGN §9.2)
      if (g.pending > 0) {
        pickBeatUntil = (game.time ?? 0) + LULL.beat;
        pickWaits = true;
      }
      redrawPanels();
      return r.card;
    },
    spend(stat) {
      if (!g.spend(stat)) return false;
      spentNow[stat]++;
      applyMods();
      bus.emit('growth:stats', { stats: { ...g.stats } });
      redrawPanels();
      return true;
    },
    unspend(stat) {
      if (!(spentNow[stat] > 0) || !g.unspend(stat)) return false;
      spentNow[stat]--;
      applyMods();
      bus.emit('growth:stats', { stats: { ...g.stats } });
      redrawPanels();
      return true;
    },
    equip(itemId) {
      const r = g.equip(itemId);
      if (!r) return false;
      applyMods();
      if (r.old) bus.emit('gear:unequip', { slot: r.item.slot, item: r.old });
      bus.emit('gear:equip', { slot: r.item.slot, item: r.item });
      hud.popup(r.item.text, { at: game.player, tone: 'loot', ms: 1800, rise: 1.2 });
      selected = itemId;
      redrawPanels();
      return true;
    },
    unequip(slot) {
      const item = g.unequip(slot);
      if (!item) return false;
      applyMods();
      bus.emit('gear:unequip', { slot, item });
      redrawPanels();
      return true;
    },
    // A drop at a place: kind 'foe' | 'learner' | 'chest' | 'person'. The chance is the kind's.
    drop(kind, at, { force = false } = {}) {
      const item = g.rollGear(kind, mods.value(P(), 'lootFind', 0), { force });
      if (!item) return null;
      place(item, at);
      return item;
    },
    open(which) {
      if (which === 'character') {
        if (hud.isOpen('character')) return charHandle;
        for (const k of STAT_NAMES) spentNow[k] = 0;
        charHandle = hud.panel({
          id: 'character',
          title: 'Character',
          className: 'tw-growth-panel tw-growth-char',
          onClose: () => (charHandle = null),
          render: (body, h) => (charHandle = h),
        });
        drawCharacter();
        return charHandle;
      }
      if (which === 'inventory') {
        if (hud.isOpen('inventory')) return gearHandle;
        gearHandle = hud.panel({
          id: 'inventory',
          title: 'Gear',
          className: 'tw-growth-panel tw-growth-gear',
          onClose: () => (gearHandle = null),
          render: (body, h) => (gearHandle = h),
        });
        drawGear();
        return gearHandle;
      }
      return null;
    },
    update(dt) {
      if (pickWaits && !hud.isOpen('levelup') && calm()) {
        pickWaits = false;
        if (g.pending > 0) api.offer();
      }
      // loot and chests are offered on E (priority 2: pick up)
      for (const rec of ground) {
        rec.t += dt;
        game.interact?.offer({ id: `loot:${rec.item.id}`, at: rec.pos, label: `Pick up ${rec.item.name}`, priority: 2, range: 1.8, use: () => pickUp(rec) });
      }
      for (const c of chests) if (!c.opened) game.interact?.offer({ id: c.id, at: c.at, label: 'Open the chest', priority: 2, range: 2, use: () => openChest(c) });
    },
    render() {
      for (const rec of ground) {
        if (!rec.sprite) continue;
        const y = (game.world?.groundAt?.(rec.pos.x, rec.pos.z) || 0) + 0.45 + Math.sin(rec.t * 2.4) * 0.07;
        rec.sprite.position.set(rec.pos.x, y, rec.pos.z);
      }
    },
    test: {
      // Tests and checks only (never a player): XP without a fight, gear without a drop.
      xp: (n) => award(n, 'test'),
      give(what = 'foe') {
        const item = typeof what === 'string' ? (GEAR.find((b) => b.base === what) ? g.makeItem(GEAR.find((b) => b.base === what)) : g.rollGear(what, 0, { force: true })) : what;
        if (item) place(item, game.player?.pos || { x: 0, z: 0 });
        return item;
      },
      pickUpAll() {
        for (const rec of ground.slice()) pickUp(rec);
      },
      core: g,
    },
    dispose() {
      disposed = true;
      offs.forEach((f) => f());
      for (const rec of ground) {
        if (rec.sprite) {
          rec.sprite.material.map?.dispose();
          rec.sprite.material.dispose();
        }
      }
      ground.length = 0;
      if (group) {
        group.traverse((o) => {
          if (o.isMesh) {
            o.geometry.dispose();
            o.material.dispose();
          }
        });
        group.parent?.remove(group);
      }
    },
  };

  offs.push(
    input.on('inventory', () => (hud.isOpen('inventory') ? hud.closePanel('inventory') : api.open('inventory'))),
    input.on('character', () => (hud.isOpen('character') ? hud.closePanel('character') : api.open('character'))),
    input.on('pick1', () => hud.isOpen('levelup') && g.current && api.pick(g.current.cards[0]?.id)),
    input.on('pick2', () => hud.isOpen('levelup') && g.current && api.pick(g.current.cards[1]?.id)),
    input.on('pick3', () => hud.isOpen('levelup') && g.current && api.pick(g.current.cards[2]?.id)),
    input.on('reroll', () => hud.isOpen('levelup') && api.reroll()),
  );
  corner();
  return api;
}
