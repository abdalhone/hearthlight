// SOUND (proto/DESIGN.md §18): the system that hears the game. The engine, the music, the
// ambience and the Settings screen live for the whole page (made at the first install, kept by
// Play again); each session only re-listens to the bus (a restart clears every listener).
//
//   install(game) -> { name: 'sound', engine, music, ambience, settings, update, render, dispose }
//   game.audio     the engine (page-lived)   game.settings   the Settings screen (page-lived)
//
// Every sound comes from an event on the bus or a public API (DESIGN §3): no other module calls
// in here. The first click or key of the page unlocks the audio; before it nothing plays.

import { createAudioEngine } from './engine.js';
import { createMusic } from './music.js';
import { createAmbience } from './ambience.js';
import { syllablesFor } from './sounds.js';
import { createSettings } from '../ui/settings.js';
import { routeInkSound } from '../ledger/window.js';
import { isTyping } from '../core/input.js';
import { pathDist, PATH_HALF } from '../world/layout.js';

export const STRIDE = 1.25; // metres between two footfalls
export const FIGHT_TAIL = 5; // s of game time the fight music lasts after the last blow
export const THREAT_RANGE = 22; // m: an awake foe this near keeps the tense layer
export const SWING_LEAD = 0.07; // s before hitAt a swing starts when no 3D body says (a billboard)
// how loud other bodies' footfalls are (positional besides): quieter than your own
export const STEP_GAIN = Object.freeze({ bramble: 0.3, goblin: 0.4, person: 0.5 });

// The ground under a foot (pure): the dirt path, else grass.
export const groundAt = (x, z) => (pathDist(x, z) <= PATH_HALF + 0.25 ? 'dirt' : 'grass');

const PAGE = new WeakMap(); // game -> its page-lived parts

function pageParts(game) {
  let p = PAGE.get(game);
  if (p) return p;
  const engine = createAudioEngine({ store: game.store });
  const music = createMusic(engine, { seed: game.seed });
  const ambience = createAmbience(engine);
  const settings = createSettings(game, engine);
  p = { engine, music, ambience, settings };
  PAGE.set(game, p);
  game.audio = engine;
  game.settings = settings;
  // the Ledger's ink and heartbeat go through the effects group (volume, mute, the hush)
  routeInkSound(() => {
    const r = engine.route('effects');
    if (r) engine.played.push({ name: 'ledger-ink', group: 'effects', at: r.ctx.currentTime, gain: 1, pan: 0 });
    return r;
  });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    // the first click or key of the page (the Start button, as a rule) wakes the audio
    const unlock = () => {
      if (!engine.unlock()) return;
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    // O and M: menu keys, also while paused, never while typing in a text box
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code !== 'KeyO' && e.code !== 'KeyM') return;
      if (isTyping(e.target) && !/^(range|checkbox|button)$/i.test(e.target.type || '')) return;
      e.preventDefault?.();
      if (e.code === 'KeyO') settings.toggle();
      else settings.mute();
    });
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    const hidden = () => engine.silence('hidden', !!document.hidden);
    document.addEventListener('visibilitychange', hidden);
    hidden();
  }
  return p;
}

export function install(game) {
  const P = pageParts(game);
  const { engine, music, ambience, settings } = P;
  const { bus } = game;
  const offs = [];
  const on = (name, fn) => offs.push(bus.on(name, fn));
  const now = () => game.time ?? 0;
  const play = (name, o) => engine.play(name, o);
  const isPlayer = (e) => !!e && e === game.player;
  const foeKind = (e) => e?.data?.ai?.kind || null;
  const at = (e) => (e?.pos ? { x: e.pos.x, z: e.pos.z } : null);

  const st = {
    stepDist: 0,
    foot: 0,
    last: null,
    acted: false, // the player's action started this step (else a press may have been refused)
    windup: null, // the player's last wind-up { at, hitAt }
    pending: [], // swings waiting for their clip's swing { e, b, at, opts }
    bodySteps: 0, // footfalls heard from the 3D bodies' own feet
    fightAt: -1e9,
    steps: 0,
  };

  // ---- the player's body and the fight ----
  // A swing's whoosh starts where the body's clip starts its swing (the 3D body's own time-warp,
  // render/actors3d/clips.js swingAt), so it peaks with the blow at hitAt; it waits on the game's
  // clock (slow motion, hit-stop) and is dropped if the swing is cut short (a stagger, a fall).
  const swingAt = (e, b) => {
    const s = game.view?.of?.(e)?.swingAt?.(b);
    return Number.isFinite(s) ? s : Math.max(b.start ?? 0, (b.hitAt ?? 0) - SWING_LEAD);
  };
  const later = (e, opts) => {
    const b = e?.busy;
    if (!b || b.hitAt == null) return void play(opts.name, opts);
    st.pending.push({ e, b, at: swingAt(e, b), opts });
  };
  on('combat:windup', ({ attacker, kind, at: t0, hitAt }) => {
    const lead = Math.max(0, (hitAt ?? t0) - (t0 ?? 0));
    if (isPlayer(attacker)) {
      st.acted = true;
      st.windup = { at: t0, hitAt };
      if (kind === 'heavy') {
        play('heavy-windup', { windup: lead });
        later(attacker, { name: 'heavy-swing' });
      }
      return;
    }
    const k = foeKind(attacker);
    if (k === 'goblin') {
      // matched to its red glint: starts with the wind-up, as long as it
      play('gob-windup', { at: at(attacker), windup: lead });
      if (kind === 'dirt') play('gob-dirt', { at: at(attacker), delay: lead });
    }
    if (k === 'bramble' || kind === 'dirt' || attacker.busy?.spec?.feint) return;
    later(attacker, { name: 'swing', variant: k === 'goblin' ? 2 : 1, pitch: k === 'goblin' ? 1.2 : 0.9, gain: 0.7, at: () => at(attacker) });
  });
  on('player:token', ({ token, combo }) => {
    if (token !== 'light' || !st.windup) return;
    later(game.player, { name: 'swing', variant: combo || 1 });
  });
  on('combat:attack', ({ attacker, kind, hit, feint, plan }) => {
    if (!attacker) return;
    if (isPlayer(attacker)) {
      if (kind === 'slash') play('swing', { variant: 2 });
      return;
    }
    const k = foeKind(attacker);
    if (k === 'bramble') return void play('cur-bite', { at: at(attacker) });
    if (feint) return;
    // a counter that lands (its plan against how you fight): the goblin laughs at you
    if (k === 'goblin' && hit && plan) play('gob-laugh', { at: at(attacker), delay: 0.15 });
  });
  on('combat:hit', ({ attacker, target, guarded, crit, kind }) => {
    if (!target) return;
    if (isPlayer(attacker) || isPlayer(target)) st.fightAt = now();
    if (guarded) return; // combat:guard sounds it
    play('hit-flesh', { at: at(target), heavy: kind === 'heavy' || kind === 'lunge', crit });
    if (isPlayer(target)) play('hurt', { delay: 0.03 });
    else if (foeKind(target) === 'bramble') play('cur-yelp', { at: at(target), delay: 0.04 });
  });
  on('combat:guard', ({ entity, broken }) => play('hit-guard', { at: at(entity), broken: !!broken }));
  on('combat:parry', ({ entity }) => play('parry', { at: at(entity) }));
  on('combat:roll', ({ entity }) => {
    if (isPlayer(entity)) {
      st.acted = true;
      play('roll');
    } else if (foeKind(entity) === 'goblin') play('gob-scuff', { at: at(entity) });
  });
  on('combat:down', ({ entity }) => {
    if (isPlayer(entity)) play('fall');
    else if (foeKind(entity) === 'bramble') play('cur-yelp', { at: at(entity), pitch: 0.8 });
  });

  // ---- feet: each 3D body's own footfalls (render/actors_view.js: a foot that lands) ----
  on('body:step', ({ entity, foot }) => {
    if (!entity?.pos || !entity.alive) return;
    const ground = groundAt(entity.pos.x, entity.pos.z);
    st.bodySteps++;
    if (isPlayer(entity)) {
      st.steps++;
      st.foot = foot;
      return void play('step', { ground, foot });
    }
    const gain = STEP_GAIN[foeKind(entity)] ?? STEP_GAIN.person;
    play('step', { ground, foot, at: at(entity), gain, gapKey: entity.id });
  });
  // the view locks on a foe, or lets go
  on('camera:lock', ({ target }) => play('lock-on', { off: !target }));

  // ---- the foes ----
  on('foe:seen', ({ foe }) => {
    const k = foeKind(foe);
    if (k === 'bramble') play('cur-growl', { at: at(foe) });
    if (k === 'goblin' && foe.data?.ai?.remembers) play('gob-remember');
  });
  on('foe:return', ({ foe, remembers }) => {
    if (remembers && foeKind(foe) === 'goblin') play('gob-remember');
  });
  on('foe:flee', ({ foe }) => {
    if (foeKind(foe) === 'goblin') play('gob-squeal', { at: at(foe) });
  });

  // ---- people ----
  on('person:speak', ({ person, text }) => {
    const who = person?.data?.people?.role || person?.id;
    play('murmur', { at: at(person), who, text, syllables: syllablesFor(text), gapKey: who });
  });
  on('talk:say', () => play('chat-send'));
  on('talk:reply', () => play('chat-recv'));

  // ---- the interface ----
  const QUIET_OPEN = new Set(['levelup', 'hook', 'end', 'fallen']); // they have their own sound
  on('hud:open', ({ id }) => {
    if (id === 'title' || id === 'pause') settings.decorate(id);
    if (!QUIET_OPEN.has(id)) play('ui-open');
  });
  on('hud:close', ({ id }) => {
    if (id !== 'levelup') play('ui-close');
  });
  on('growth:level', () => play('levelup'));
  on('growth:pick', () => play('card-pick'));
  on('growth:offer', ({ rerolled }) => rerolled && play('reroll'));
  on('loot:pickup', ({ item }) => play('loot', { rarity: item?.rarity }));
  on('gear:equip', () => play('equip'));
  on('loot:drop', ({ at: p }) => {
    // a drop at one of the world's chests is that chest opening
    const chests = game.world?.spawns?.chest || [];
    if (p && chests.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 1.6)) play('chest', { at: p });
  });
  on('item:pickup', ({ item }) => {
    if (item === 'sealed-note') {
      play('note-open');
      play('hook-sting', { delay: 0.7 });
    } else play('loot', { rarity: 'common' });
  });
  on('chapter:end', () => play('end-swell'));

  // cards already open (the title card opens before this system is installed)
  for (const id of ['title', 'pause']) if (game.hud.isOpen(id)) settings.decorate(id);

  const sys = {
    name: 'sound',
    engine,
    music,
    ambience,
    settings,
    groundAt,
    state: st,
    update() {
      const p = game.player;
      // out of stamina: a swing or roll was pressed and refused for want of breath
      const inp = game.input;
      if (p?.alive && !st.acted && (inp.pressed('light') || inp.pressed('heavy') || inp.pressed('roll')) && p.staminaMax > 0 && p.stamina < p.staminaMax * 0.2 && !(p.busy && p.busy.until > now())) play('tired');
      st.acted = false;
      // the swings whose clip has reached its swing
      for (let i = st.pending.length - 1; i >= 0; i--) {
        const w = st.pending[i];
        if (w.e.busy !== w.b || !w.e.alive) st.pending.splice(i, 1);
        else if (now() >= w.at - 1e-6) {
          st.pending.splice(i, 1);
          const o = { ...w.opts };
          if (typeof o.at === 'function') o.at = o.at();
          play(o.name, o);
        }
      }
      // footfalls by the ground under them: a 3D body's own feet say when (body:step); a flat
      // billboard (?quality=low, the models still loading) steps by the distance walked
      const bodyFeet = !!(p && game.view?.of?.(p)?.is3d);
      if (p && bodyFeet) st.last = null;
      if (p && !bodyFeet) {
        const pos = p.pos;
        if (st.last && p.alive && !(p.busy?.kind === 'roll')) {
          const d = Math.hypot(pos.x - st.last.x, pos.z - st.last.z);
          if (d < 1) st.stepDist += d; // a teleport (a restart, a check) is not a walk
          if (st.stepDist >= STRIDE) {
            st.stepDist = 0;
            st.foot ^= 1;
            st.steps++;
            play('step', { ground: groundAt(pos.x, pos.z), foot: st.foot });
          }
        }
        st.last = { x: pos.x, z: pos.z };
      }
      // the music's layers: a foe awake nearby (tense), a fight now or a moment ago
      let threat = false;
      if (p) {
        for (const e of game.entities?.ofKind?.('foe') || []) {
          if (!e.alive || e.removed) continue;
          const mode = e.data?.ai?.mode;
          if ((mode === 'fight' || mode === 'flee') && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < THREAT_RANGE) threat = true;
        }
        const eng = game.combat?.engaged?.();
        if (eng && eng.alive && p.alive) st.fightAt = Math.max(st.fightAt, now() - 1);
      }
      music.set({ tense: threat, fight: now() - st.fightAt < FIGHT_TAIL });
    },
    render() {
      // the ears: the camera's focus (the player), turned as the camera is
      const p = game.player;
      const cam = game.three?.camera;
      if (p && cam) {
        let fx = p.pos.x - cam.position.x;
        let fz = p.pos.z - cam.position.z;
        const n = Math.hypot(fx, fz) || 1;
        fx /= n;
        fz /= n;
        // a camera looking along +z has +x on its left: its right hand is (-fz, fx)
        engine.setListener({ x: p.pos.x, z: p.pos.z, rx: -fz, rz: fx });
      }
      // the pause card hushes everything (a Settings screen opened from it lets you hear)
      engine.silence('pause', game.hud.isOpen('pause') && !game.hud.isOpen('settings'));
      // a paused game (a level-up pick, a card) is a lull: the fight's drums settle
      if (game.paused) music.set({ fight: false });
      music.tick();
      const area = p ? game.world?.areaAt?.(p.pos) || game.world?.area || null : null;
      ambience.tick({ area, listener: engine.listener, fire: game.world?.spawns?.fire || null });
    },
    dispose() {
      for (const off of offs) off();
      offs.length = 0;
    },
  };
  return sys;
}
