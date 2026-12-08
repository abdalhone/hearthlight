// GROWTH's Ledger (proto/DESIGN.md §10): the player's secret system. It does not exist at the
// start of a first run: no window, no hint, no key. It wakes in the learning goblin's first fight,
// only after minutes of play and only once the goblin's model has truly learned something; then it
// grows, stage by stage, by the player out-adapting what learns them. Play again keeps its stage.
//
//   install(game) -> ledger system:
//     update(dt, t) / render(alpha, realDt) / dispose()
//     stage                     0 = not yet woken, 1 Whispers, 2 Tallies, 3 Foresight, 4 Truth-sense
//     meter, meterMax           the hidden growth meter (tests; never shown as a number)
//     lines() -> [{ text, obsKey, foeId, stage, at, count, plan }]   what it has written; every
//                               line names the observation it came from (DESIGN §10.2)
//     open() / close() / toggle() / isOpen()
//     stageUp()                 a stage-up IF every gate is open (never skips a stage or a gate)
//     applyCard(card)           a picked Ledger card (GROWTH's picks call it)
//     blockers()                what the next stage still waits for (tests, F3)
//     test                      a hook for tests and checks only: fastForward(seconds), core
//   It reads only: game.ai.learners(), game.ai.snapshot(id), the ai:* events, person:discord,
//   game.mods ('ledgerClarity', 'ledgerReach', 'foresightMs', 'truthSense'), story facts (the hook).
//   Events: ledger:meter, ledger:stage, ledger:line, ledger:foresight, ledger:flicker,
//   ledger:open, ledger:close.

import { KEYS } from '../core/store.js';
import { LEDGER, STAGES } from './gates.js';
import { createLedgerCore } from './core.js';
import { lineFor, factsOf, MOMENTS } from './words.js';
import { createStandInLearner, normalizeToken } from './standin.js';
import { renderWindow, showSlip, showMoment, renderSigil, inkSound } from './window.js';
import { Billboard } from '../render/billboard.js';

// What survives Play again and a reload: the Ledger's stage and its way toward the next (the hidden
// meter, the out-adapts counted for it), with the goblin's memory (FIGHT's). Nothing else.
export const LEDGER_KEY = KEYS.ledger; // core/store.js KEYS

const DOM = typeof document !== 'undefined';

// Where Foresight's ghost stands: where FIGHT says the committed move takes the foe (`to` on
// ai:intent: the side its hop really goes to, the end of a lunge at its real aim), facing you.
// Only an intent without `to` falls back to a guess along the line between you.
export function ghostSpot(foePos, playerPos, evt = {}) {
  const dx = playerPos ? playerPos.x - foePos.x : 0;
  const dz = playerPos ? playerPos.z - foePos.z : 1;
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d;
  const uz = dz / d;
  const to = evt.to && Number.isFinite(evt.to.x) && Number.isFinite(evt.to.z) ? evt.to : null;
  if (to) {
    const fx = playerPos ? playerPos.x - to.x : ux;
    const fz = playerPos ? playerPos.z - to.z : uz;
    return { x: to.x, z: to.z, facing: Math.atan2(fx, fz) };
  }
  const step = { lunge: Math.min(1.6, d - 0.8), stab: Math.min(0.7, d - 0.7), sidestep: 0, 'back-off': -1, dirt: 0.2, feint: 0.4, flee: -1.5 }[evt.move] ?? 0.5;
  return { x: foePos.x + ux * step, z: foePos.z + uz * step, facing: Math.atan2(ux, uz) };
}

export function install(game) {
  const { bus, hud, input, mods, store } = game;
  const saved = store?.get(LEDGER_KEY, null);
  const kept = saved && saved.v === 1 ? saved : null;
  const core = createLedgerCore({ stage: kept?.stage ?? 0, meter: kept?.meter ?? 0, outadapts: kept?.outadapts ?? 0, played: kept?.played ?? 0 });
  const P = () => game.player?.id || 'player';
  const written = []; // every line, oldest first
  const shown = new Map(); // `${foeId}|${obsKey}` -> the line now on the page for it
  const fresh = new Set(); // keys written since the window last drew them
  let note = null; // a stage line still writing itself
  let slip = null;
  let flickerUntil = -Infinity;
  let checkT = 0;
  let refreshT = 0;
  let hasBeaten = new Set();
  const away = new Set(); // learners that got away unbeaten: still to be met (DESIGN §7.5, §10.1)
  let standIn = null;
  const ghosts = new Map(); // foeId -> { bb, until, from, move, foe }

  // Where the learners are: FIGHT's AI, or (while it is BASE's placeholder) the stand-in.
  const src = () => {
    if (standIn) return standIn;
    return game.ai && !game.ai.placeholder ? game.ai : null;
  };
  const learners = () => {
    try {
      return src()?.learners?.() || [];
    } catch {
      return [];
    }
  };
  const snap = (id) => {
    try {
      return src()?.snapshot?.(id) || null;
    } catch {
      return null;
    }
  };
  const isLearner = (e) => !!e && learners().includes(e.id);
  const reach = () => mods.value(P(), 'ledgerReach', LEDGER.reach);
  const clarity = () => mods.value(P(), 'ledgerClarity', LEDGER.clarity);
  const foeEntity = (id) => game.entities?.get?.(id) || null;
  const distTo = (e) => (e && game.player ? Math.hypot(e.pos.x - game.player.pos.x, e.pos.z - game.player.pos.z) : Infinity);
  const inReach = (id) => distTo(foeEntity(id)) <= reach();

  // The stage and its way toward the next one (the hidden meter, the out-adapts counted for it):
  // the Ledger's own growth, kept by Play again and a reload. Its time gates start over each run,
  // except the first: asleep, the play it has seen is kept (`played`), so the awakening's four
  // minutes are the player's own play, not one run's (a chapter can end before minute 4).
  let savedPlay = core.playTime;
  function save() {
    const rec = { v: 1, stage: core.stage, meter: core.meter, outadapts: core.outadaptsInStage, savedAt: Date.now() };
    if (core.stage === 0) rec.played = Math.round(core.playTime * 10) / 10;
    savedPlay = core.playTime;
    store?.set(LEDGER_KEY, rec);
  }

  // ---- writing lines: only from the snapshot, only true ----
  function writeFor(foeId, { quiet = false } = {}) {
    if (core.stage < 1) return [];
    const s = snap(foeId);
    if (!s || !Array.isArray(s.observations)) return [];
    const max = 1 + Math.floor(clarity());
    const out = [];
    // a foe that no longer fights you (beaten, or gone): its Whispers tell what it watched
    const past = s.alive === false;
    const top = s.observations.slice(0, max);
    // the window shows what it holds now: a line of an observation that has left its top goes
    // (else a section mixes what it held with what it holds, and tenses with them)
    const keep = new Set(top.map((o) => `${foeId}|${o.key}`));
    let pruned = false;
    for (const [k, l] of shown) {
      if (l.foeId === foeId && !keep.has(k)) {
        shown.delete(k);
        fresh.delete(k);
        pruned = true;
      }
    }
    for (const o of top) {
      const text = lineFor(o, core.stage, clarity(), { past });
      if (!text) continue;
      const key = `${foeId}|${o.key}`;
      const prev = shown.get(key);
      if (prev && prev.text === text && prev.stage === core.stage) continue;
      const line = { text, obsKey: o.key, foeId, stage: core.stage, at: game.time ?? 0, past, ...factsOf(o, core.stage) };
      written.push(line);
      if (written.length > LEDGER.keepLines) written.shift();
      shown.set(key, line);
      fresh.add(key);
      out.push(line);
      bus.emit('ledger:line', { text, obsKey: o.key, foeId, stage: core.stage });
    }
    if (out.length && !quiet) announce(out[0].text);
    if (out.length || pruned) redraw();
    return out;
  }
  // A foe the player no longer fights (beaten, or gone where the Ledger cannot reach): its lines in
  // the past at once, wherever it is.
  const tellPast = (id) => core.stage >= 1 && writeFor(id, { quiet: true });
  // The goblin back, remembering you: the same creature in a new body. The one that got away gives
  // its place in the window to it (its lines are written afresh as it is read).
  function forget(id) {
    let gone = false;
    for (const [k, l] of shown) {
      if (l.foeId !== id) continue;
      shown.delete(k);
      fresh.delete(k);
      gone = true;
    }
    if (gone) redraw();
  }

  // Every line still on the page tells what the foe's model holds NOW (DESIGN §10.2), not only the
  // top lines writeFor rewrites: a line whose plan the foe no longer holds (or holds anew), or
  // whose foe has stopped fighting you (its words turn to the past), is written again from the
  // snapshot; a line whose observation is gone (what follows what changed) leaves the page. Counts
  // in a line stay what it saw then (still true: it has seen at least that many).
  function revalidate(foeId) {
    if (core.stage < 1) return 0;
    let s = null;
    let changed = 0;
    for (const [key, l] of [...shown]) {
      if (l.foeId !== foeId || l.stage !== core.stage) continue;
      s ??= snap(foeId);
      if (!s || !Array.isArray(s.observations)) return changed;
      const past = s.alive === false;
      const o = s.observations.find((x) => x.key === l.obsKey);
      const facts = o ? factsOf(o, core.stage) : null;
      if (o && facts.plan === l.plan && !!l.past === past) continue;
      changed++;
      const text = o ? lineFor(o, core.stage, clarity(), { past }) : null;
      if (!text) {
        shown.delete(key);
        fresh.delete(key);
        continue;
      }
      const line = { text, obsKey: o.key, foeId, stage: core.stage, at: game.time ?? 0, past, ...facts };
      written.push(line);
      if (written.length > LEDGER.keepLines) written.shift();
      shown.set(key, line);
      fresh.add(key);
      bus.emit('ledger:line', { text, obsKey: o.key, foeId, stage: core.stage });
    }
    if (changed) redraw();
    return changed;
  }

  function announce(text) {
    if (!DOM) return;
    if (api.isOpen()) {
      inkSound('quill');
      return;
    }
    slip = showSlip(hud.slot('ledger'), { text, ms: LEDGER.popMs, onClose: () => (slip = null) });
    inkSound('quill');
  }

  // ---- the window ----
  function windowState() {
    const ids = new Set();
    for (const l of shown.values()) if (l.stage === core.stage) ids.add(l.foeId);
    const foes = [...ids].map((foeId) => {
      const s = snap(foeId);
      // what it holds now: this stage's lines, each said once
      const seen = new Set();
      const lines = [...shown.entries()]
        .filter(([, l]) => l.foeId === foeId && l.stage === core.stage && !seen.has(l.text) && seen.add(l.text))
        .map(([k, l]) => ({ ...l, fresh: fresh.has(k) }))
        .slice(-(2 + Math.floor(clarity())));
      return { foeId, name: s?.name || foeEntity(foeId)?.name || 'Something', lines };
    });
    return { stage: core.stage, foes, note, waiting: core.stage >= 1 && core.stage < 4 && core.meter >= core.meterMax && !core.ready(), flicker: game.time < flickerUntil };
  }
  let handle = null;
  function redraw() {
    if (!DOM) return;
    renderSigil(hud.slot('corner'), { stage: core.stage, flicker: (game.time ?? 0) < flickerUntil, onClick: () => api.toggle() });
    if (!handle || handle.closed || !handle.body) return;
    renderWindow(handle.body, windowState());
    handle.el.classList.remove('tw-ledger-s1', 'tw-ledger-s2', 'tw-ledger-s3', 'tw-ledger-s4');
    handle.el.classList.add(`tw-ledger-s${core.stage}`);
    fresh.clear();
    note = null;
  }

  // ---- the moments ----
  // The stage-up's short cut-in goes through WORLD's cinema (its 'ledger' preset and priorities,
  // so it never cuts over a running fight cut-in); a plain one only when no world draws them.
  function cut(duration) {
    if (game.world?.shot) game.world.shot('ledger', game.player);
    else game.cutin?.({ target: game.player, duration, letterbox: true });
  }
  // `late`: the fight ended before minute 4 and it wakes in the quiet after (DESIGN §10.1), with
  // what the foe watched while it fought you (its model, told in the past). `held`: in a fight, the
  // fight holds its breath while the moment plays (below).
  function doAwaken(foeId, { late = false, held = false } = {}) {
    if (!core.awaken()) return;
    save();
    if (held) holdFight(); // first: the fight is held from the moment the Ledger opens
    bus.emit('ledger:stage', { stage: 1, name: STAGES[1] });
    cut(1.8); // one cut-in system: WORLD's 'ledger' shot (DESIGN §6.4)
    if (DOM) showMoment(hud.root || document.body, { ...(late ? MOMENTS.awakenLate : MOMENTS.awaken), stage: 1, ...(held ? { ms: LEDGER.moment.hold.ms } : {}) });
    inkSound('heart');
    writeFor(foeId, { quiet: true });
    note = late ? MOMENTS.firstLate : MOMENTS.first;
    setTimeout(() => !disposed && (wantOpen = true), 900);
    redraw();
  }
  function doStageUp({ held = false } = {}) {
    const st = core.stageUp();
    if (!st) return 0;
    save();
    if (held) holdFight();
    bus.emit('ledger:stage', { stage: st, name: STAGES[st] });
    cut(1.4);
    if (DOM) showMoment(hud.root || document.body, { ...MOMENTS.stage[st], stage: st, ...(held ? { ms: LEDGER.moment.hold.ms } : {}) });
    inkSound('heart');
    for (const id of learners()) if (inReach(id)) writeFor(id, { quiet: true });
    note = MOMENTS.stageLine[st];
    setTimeout(() => !disposed && (wantOpen = true), 900);
    redraw();
    return st;
  }
  // After a moment the window opens wider, but never over a card or a pick that holds the game
  // (the level-up pick, the hook's card): it waits until the game runs again.
  let wantOpen = false;
  function openIfClear() {
    if (!wantOpen || disposed || game.loop?.paused) return;
    wantOpen = false;
    if (api.isOpen()) redraw();
    else api.open();
  }
  function meterEvent(reason) {
    save();
    bus.emit('ledger:meter', { value: core.meter, max: core.meterMax, reason });
  }

  // ---- Foresight: a ghost of the foe's committed move (DESIGN §10.3) ----
  function onIntent(evt) {
    if (!evt || !isLearner({ id: evt.foeId }) || !inReach(evt.foeId)) return;
    const foe = foeEntity(evt.foeId);
    if (!foe || !foe.look) return;
    const now = game.time ?? 0;
    const ms = Math.min(LEDGER.foresight.maxMs, mods.value(P(), 'foresightMs', LEDGER.foresight.ms));
    const r = core.foresight(evt, now, { ms });
    if (!r) return;
    let g = ghosts.get(evt.foeId);
    if (!g && game.three?.scene) {
      try {
        const bb = new Billboard(foe.look, { shadow: false });
        game.three.scene.add(bb.root);
        g = { bb };
        ghosts.set(evt.foeId, g);
      } catch {
        g = { bb: null };
      }
    }
    if (g) Object.assign(g, { from: r.from, until: r.until, move: evt.move, foe, at: ghostSpot(foe.pos, game.player?.pos, evt) });
    bus.emit('ledger:foresight', { foeId: evt.foeId, move: evt.move, until: r.until });
  }

  // ---- a quiet moment (the late awakening): no foe near, no cut-in, nothing open ----
  let quietSince = null;
  function quietNow() {
    const p = game.player;
    if (!p || p.alive === false || game.loop?.paused) return false;
    if (game.rig?.cutting) return false;
    if ((hud.panels?.() || []).length) return false; // no card (title, how-to, hook, end…), no chat, no panel
    const fighting = game.people?.settled?.() || {};
    for (const e of game.entities?.all?.() || []) {
      if (e === p || e.removed || e.alive === false) continue;
      const foe = e.kind === 'foe' || (e.kind === 'person' && fighting[e.id] === 'fighting') || (e.team !== p.team && e.busy?.kind?.startsWith?.('attack:'));
      if (foe && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < LEDGER.awaken.quietFoe) return false;
    }
    return true;
  }

  // ---- a moment in a fight (DESIGN §10.1): it waits for a lull, and the fight holds its breath ----
  // The awakening and a stage-up take your view (the cut-in hides the HUD and the edge marks, the
  // ink covers the screen): in a fight they come only at a lull of it, and time all but stops while
  // they play (written cooperatively, like WORLD's slow motion: only over a scale of 1 or its own,
  // and given back only while it is still its own). The cut-in ends with the hold.
  let lastBlowAt = -1e9;
  const M = LEDGER.moment;
  const near = (e, p, r) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < r;
  function fightNear() {
    const p = game.player;
    if (!p) return false;
    const fighting = game.people?.settled?.() || {};
    for (const e of game.entities?.all?.() || []) {
      if (e === p || e.removed || e.alive === false) continue;
      if ((e.kind === 'foe' || (e.kind === 'person' && fighting[e.id] === 'fighting')) && near(e, p, M.fightNear)) return true;
    }
    return false;
  }
  function lull() {
    const p = game.player;
    if (!p || p.alive === false) return false;
    if (game.rig?.cutting || (typeof game.loop?.timeScale === 'number' && game.loop.timeScale !== 1)) return false; // no cut-in, no slow motion
    if (p.busy && p.busy.kind !== 'block') return false;
    if ((game.time ?? 0) - lastBlowAt < M.lullAfter) return false;
    for (const e of game.entities?.all?.() || []) {
      if (e === p || e.removed || e.alive === false || e.team === p.team) continue;
      if (e.busy?.kind?.startsWith?.('attack:') && near(e, p, M.lullNear)) return false;
    }
    return true;
  }
  let hold = null; // { t: real seconds, wrote: the scale it last wrote, cutDone }
  function holdFight() {
    const loop = game.loop;
    if (!loop || typeof loop.timeScale !== 'number' || loop.timeScale !== 1) return false;
    loop.timeScale = M.hold.scale;
    hold = { t: 0, wrote: M.hold.scale, cutDone: false };
    return true;
  }
  function holdTick(realDt) {
    if (!hold) return;
    const loop = game.loop;
    if (!loop || loop.timeScale !== hold.wrote) {
      hold = null; // someone else's scale now
      return;
    }
    hold.t += Math.min(0.25, Math.max(0, +realDt || 0));
    const on = M.hold.ms / 1000;
    if (hold.t < on) return;
    if (!hold.cutDone) {
      hold.cutDone = true;
      if (game.rig?.cut?.kind === 'ledger') game.rig.endCut?.();
    }
    const k = Math.min(1, (hold.t - on) / (M.hold.backMs / 1000));
    const v = k >= 1 ? 1 : M.hold.scale + (1 - M.hold.scale) * k;
    loop.timeScale = v;
    hold.wrote = v;
    if (k >= 1) hold = null;
  }

  // ---- listeners ----
  const offs = [];
  const on = (n, fn) => offs.push(bus.on(n, fn));
  on('combat:windup', ({ attacker } = {}) => {
    const p = game.player;
    // your own swing, or a foe's near you; an ally's blows at a foe (the hunter beside you) are no
    // threat to you, and counting them left a fight with her in it no lull at all
    if (attacker && p && (attacker === p || (attacker.team !== p.team && near(attacker, p, M.lullNear)))) lastBlowAt = game.time ?? 0;
  });
  on('combat:hit', ({ attacker, target } = {}) => {
    const p = game.player;
    if (p && (attacker === p || target === p)) lastBlowAt = game.time ?? 0;
  });
  let lastPredFoe = null;
  on('ai:predict', (p) => {
    if (!p) return;
    lastPredFoe = p.foeId;
    core.notePrediction(p.foeId, p, game.time ?? 0);
  });
  on('player:token', (tk) => {
    const id = tk?.foeId || lastPredFoe;
    const token = normalizeToken(tk);
    if (!id || !token || token === 'step-in' || token === 'step-out') return;
    // a prediction comes true only against a foe still standing: a swing at the air after it
    // fell is not something it foresaw
    const foe = foeEntity(id);
    if (foe && foe.alive === false) return;
    core.noteToken(id, token, Number.isFinite(tk.at) ? tk.at : (game.time ?? 0));
    // what it just saw may have changed a plan a line on the page names (FIGHT's AI hears the
    // token first: it is installed before the Ledger)
    if (core.stage >= 1 && isLearner({ id })) revalidate(id);
  });
  on('ai:learned', ({ foeId } = {}) => {
    if (core.stage >= 1 && foeId && inReach(foeId)) writeFor(foeId);
  });
  on('ai:intent', onIntent);
  on('ai:outadapted', (e = {}) => {
    if (!isLearner({ id: e.foeId })) return;
    if (core.gain('outadapted', e.confidence)) meterEvent('outadapted');
    else if (core.stage >= 1 && core.stage < 4) save(); // a full meter still counts the out-adapt
  });
  on('ai:habit', (e = {}) => {
    if (core.gain('habit')) meterEvent('habit');
  });
  on('combat:down', ({ entity, by } = {}) => {
    if (entity && isLearner(entity)) tellPast(entity.id);
    if (!entity || !isLearner(entity) || hasBeaten.has(entity.id)) return;
    if (by && by.kind !== 'player' && by.id !== P() && by.team !== 'player') return; // you, or your ally beside you
    hasBeaten.add(entity.id);
    if (core.gain('beaten')) meterEvent('beaten');
  });
  const gotAway = new Set(); // learners that got away (spared or not): a returning one takes their place
  on('foe:escaped', ({ foe } = {}) => {
    if (foe && isLearner(foe) && !hasBeaten.has(foe.id)) away.add(foe.id); // it will be back (a spared one will not)
    if (foe && isLearner(foe)) {
      gotAway.add(foe.id);
      tellPast(foe.id);
    }
    if (foe && isLearner(foe) && core.gain('escaped')) meterEvent('escaped');
  });
  on('foe:return', ({ foe } = {}) => {
    away.clear();
    for (const id of gotAway) if (id !== foe?.id) forget(id);
    gotAway.clear();
  });
  // the hook: the wax-sealed note (any of PEOPLE's facts for it)
  const hook = () => {
    core.hookSeen = true;
  };
  on('story:deed', (d = {}) => d.kind === 'hook' && hook());
  on('item:pickup', (d = {}) => d.item === 'sealed-note' && hook());
  on('story:beat', (d = {}) => ['hook', 'reckoning', 'end'].includes(d.beat) && hook());
  on('person:discord', ({ personId, strength } = {}) => {
    if (!core.flicker(strength, mods.value(P(), 'truthSense', LEDGER.truth.threshold))) return;
    const until = (game.time ?? 0) + LEDGER.truth.flickerMs / 1000;
    flickerUntil = until;
    bus.emit('ledger:flicker', { personId, until });
    inkSound('heart');
    if (DOM && !api.isOpen()) showSlip(hud.slot('ledger'), { text: MOMENTS.flicker, kicker: 'Truth-sense', ms: LEDGER.truth.flickerMs + 800 });
    redraw();
    setTimeout(() => !disposed && redraw(), LEDGER.truth.flickerMs + 50);
  });
  offs.push(
    input.on('ledger', () => {
      if (core.stage >= 1) api.toggle(); // asleep: the key does nothing (it does not exist yet)
    }),
  );

  let disposed = false;
  const api = {
    name: 'ledger',
    get stage() {
      return core.stage;
    },
    get meter() {
      return core.meter;
    },
    get meterMax() {
      return core.meterMax;
    },
    lines: () => written.slice(),
    isOpen: () => hud.isOpen('ledger'),
    open() {
      if (core.stage < 1) return null; // nothing to open yet
      if (api.isOpen()) return handle;
      slip?.close?.();
      for (const k of shown.keys()) fresh.add(k);
      handle = hud.panel({
        id: 'ledger',
        title: 'The Ledger',
        className: `tw-ledger tw-ledger-s${core.stage}`,
        pauses: false,
        onClose: (reason) => {
          handle = null;
          if (reason !== 'reset') bus.emit('ledger:close', {});
        },
        render: (body, h) => {
          handle = h;
          if (h.el) h.el.addEventListener('pointerdown', (e) => e.stopPropagation());
        },
      });
      redraw();
      bus.emit('ledger:open', {});
      return handle;
    },
    close: () => hud.closePanel('ledger'),
    toggle: () => (api.isOpen() ? api.close() : api.open()),
    stageUp: () => doStageUp(),
    blockers: () => core.blockers(),
    applyCard(card) {
      const id = card?.id;
      if (id === 'turnedPage' && core.fill()) meterEvent('card');
      if (id === 'steadyQuill') core.quill++;
      if (id === 'longSight') core.sight++;
      redraw();
    },
    update(dt) {
      core.tick(dt);
      openIfClear();
      checkT -= dt;
      refreshT -= dt;
      if (checkT > 0) return;
      checkT = 0.25;
      const ids = learners();
      if (core.stage === 0) {
        if (core.playTime - savedPlay >= LEDGER.savePlayEvery) save(); // asleep: its clock is kept (a reload too)
        const ended = new Set(); // learners whose fight is over: beaten, or gone
        let standing = false; // a learner still on its feet here: met again, it wakes in that fight
        for (const id of ids) {
          const s = snap(id);
          if (!s) continue;
          if (s.alive === false) ended.add(id);
          else standing = true;
          core.noteSamples(id, s.samples || 0);
          const engaged = game.combat?.engaged?.();
          const inFight = s.alive !== false && inReach(id) && (engaged?.id === id || distTo(foeEntity(id)) <= 8);
          if (inFight) core.noteFight(id);
          // in the fight: at a lull of it, and the fight holds its breath while the moment plays
          if (core.canAwaken(id, { inFight }) && lull()) {
            doAwaken(id, { held: true });
            break;
          }
        }
        // the fight ended before minute 4 (the foe beaten, or gone): it wakes at the next quiet
        // moment after it. A foe still on its feet is met again, and wakes it in that fight: one
        // standing here, or one that got away unbeaten (the story brings it back, §7.5) until it
        // has come back and been fought.
        if (core.stage === 0) {
          if (standing) away.clear(); // it came back (a new body, its memory kept)
          if (standing || away.size || !quietNow()) quietSince = null;
          else {
            quietSince ??= core.playTime;
            const quiet = core.playTime - quietSince >= LEDGER.awaken.quietFor;
            const id = ids.find((i) => core.canAwakenLate(i, { quiet, ended: ended.has(i) }));
            if (id) doAwaken(id, { late: true });
          }
        }
        return;
      }
      if (core.ready()) {
        const fight = fightNear();
        if (!fight || lull()) doStageUp({ held: fight });
      }
      if (refreshT <= 0) {
        refreshT = 2;
        for (const id of ids) if (inReach(id)) writeFor(id, { quiet: true });
      }
      // what is on the page stays true (a plan it dropped is never left claimed)
      for (const id of ids) revalidate(id);
    },
    render(alpha, realDt = 1 / 60) {
      holdTick(realDt);
      openIfClear();
      const now = game.time ?? 0;
      for (const g of ghosts.values()) {
        if (!g.bb) continue;
        const on = g.until && now < g.until;
        if (!on) {
          g.bb.root.visible = false;
          continue;
        }
        const k = Math.max(0, Math.min(1, (now - g.from) / Math.max(0.01, g.until - g.from)));
        const anim = g.move === 'lunge' || g.move === 'stab' ? 'attack' : 'walk';
        g.bb.update({ x: g.at.x, y: g.foe.pos.y || 0, z: g.at.z, facing: g.at.facing, camYaw: game.rig?.yaw ?? 0, camPitch: game.rig?.pitch ?? 0.5, anim, elapsed: k * 0.4, fx: { alpha: 0.5 * (1 - k * 0.6), tint: '#9ad8ff' } });
      }
    },
    test: {
      // Test-only: move the Ledger's play clock forward (gates are measured in play time).
      fastForward(seconds) {
        core.tick(Math.max(0, +seconds || 0));
        checkT = 0;
      },
      core,
      gates: LEDGER,
      lull: () => lull(), // is the fight at a lull now (a moment may come)
      source: () => src(),
      // what the window shows now (its foes and their lines), with or without the DOM; `view` is the
      // same (verifier B's name, kept for its tests)
      page: () => windowState(),
      view: () => windowState(),
      check() {
        checkT = 0;
        api.update(0);
      },
    },
    dispose() {
      disposed = true;
      if (hold && game.loop?.timeScale === hold.wrote) game.loop.timeScale = 1; // a restart mid-moment
      hold = null;
      if (core.stage === 0 && core.playTime > savedPlay) save(); // Play again: the play it saw is kept
      offs.forEach((f) => f());
      standIn?.dispose();
      slip?.close?.();
      for (const g of ghosts.values()) {
        if (!g.bb) continue;
        g.bb.root.parent?.remove(g.bb.root);
        g.bb.dispose();
      }
      ghosts.clear();
      try {
        if (DOM) hud.slot('corner').querySelector('.tw-ledger-chip')?.remove();
      } catch {
        /* a fake HUD */
      }
    },
  };

  // FIGHT's AI not here yet (BASE's placeholder): a stand-in learner behind the same contract,
  // bound to the placeholder foe. Created after the listeners above, like FIGHT's AI is installed
  // before the Ledger. Never used once the real AI is in.
  if (game.ai?.placeholder) {
    const foe = game.ai.foes?.()[0];
    if (foe) standIn = createStandInLearner({ bus, foe, clock: () => game.time ?? 0 });
  }
  if (core.stage >= 1) redraw();
  return api;
}
