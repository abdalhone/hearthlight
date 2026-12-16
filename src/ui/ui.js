// The DOM user interface (DESIGN.md §14). This facade owns the layers, the stack of
// open panels, hotkeys and the event listeners that turn game events into HUD
// updates, toasts and popups. Each screen lives in its own module.

import { godEye } from '../god/focus.js';
import { h, isTouchDevice, prefersReducedMotion } from './dom.js';
import { isTextTarget } from '../core/input.js';
import { Hud } from './hud.js';
import { Chat } from './chat.js';
import { Toasts } from './toast.js';
import { Coach } from './coach.js';
import { MindPanel } from './mind_panel.js';
import { PeoplePanel } from './people_panel.js';
import { DialogPanel } from './dialog.js';
import { InventoryPanel, ChestPanel } from './inventory.js';
import { SettingsPanel } from './settings_panel.js';
import { TitleScreen } from './title.js';
import { TouchControls } from './touch.js';
import { VillageUI } from './village_ui.js';
import { VillageLifePanel } from './village_life_view.js';
import { WorldMap } from './world_map.js';
import { buildPause, buildSign, buildDiary, Fader, Vignette } from './overlays.js';
import { buildNotices, noticesAllowed, noticesPlugin } from './notices.js';
import { makeConfirm } from './modal.js';
import { COMMANDS, JOBS, REJOIN, pickAck } from './content.js';
import { itemIconUrl } from './art.js';
import { itemName } from '../entities/items.js';
import { normalizeArgs } from '../ai/brain/actions.js';
import { gainText, frac, truncate } from './format.js';
import { companionshipOf, companionshipLabel, companionshipReason, deedLabel, requestAnswer } from './lyra_view.js';
import { applyUiZoom } from './ui_scale.js';
import { holderOf, isLyra as isLyraPerson, lyraDead } from '../core/party.js';
import { displayName } from './companion_view.js';
import { HomePointer } from './home_pointer.js';
import { nearestTalkTarget, NEAR, LYRA as LYRA_ID } from './chat_target.js';
import { buildLetterPanel } from './letter_view.js';
import { strangerOnly } from '../god/stranger_only.js';
import { hears, cryLoudness, placeOfSound } from '../ai/hearing.js';
import { seesActor } from '../ai/sight.js';

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch (err) {
    console.warn('[ui]', err);
    return fallback;
  }
}

function clone(o) {
  try {
    return o == null ? null : JSON.parse(JSON.stringify(o));
  } catch {
    return null;
  }
}

const ACCEPTED = new Set(['accept', 'accept_conditional']);

// How the chat marks a change in where she stands with the player.
const STATE_LINES = {
  together: (n) => `${n} travels with you again.`,
  wary: (n) => `${n} is wary of you now.`,
  apart: (n) => `${n} is going her own way for now.`,
  left: (n) => `${n} has left you.`,
  gone: (n) => `${n} has cut you off. She is home with her own people now; near her, she still hears you.`,
};

// The notice for a cry for help the player did not cause (standing rule 6): by the player's
// own eyes and ears. Seen, the cry has a name; heard and not seen, it is a sound and a
// place ("A muffled cry for help, from the Ember Kettle."); unheard, there is no notice.
export function helpCryText(g, p) {
  const v = p?.victim;
  const ent = v && typeof v === 'object' ? v : safe(() => g.entities?.get?.(v));
  const P = g?.player;
  if (!ent || !P) return null;
  const x = Number.isFinite(p?.x) ? p.x : ent.x;
  const y = Number.isFinite(p?.y) ? p.y : ent.y;
  const name = isLyraPerson(g, ent) || ent.id === 'lyra' ? g.settings?.companionName || ent.name || 'Lyra' : String(ent.name || ent.id || '').split(' ')[0];
  if (safe(() => seesActor(g, P, ent), false)) return `${name} is shouting for help!`;
  const how = safe(() => hears(g, P, x, y, cryLoudness(p?.severity)), null);
  if (!how) return null;
  const at = safe(() => placeOfSound(g, x, y), null);
  const where = at ? safe(() => g.locations?.get?.(at)?.name, null) : null;
  if (how === 'muffled') return `A muffled cry for help${where ? `, from ${where}` : ', somewhere behind the walls'}.`;
  return `Someone is shouting for help${where ? `, over by ${where}` : ''}!`;
}

export class UI {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.stack = []; // open panels, top last
    this.chat = new Chat(this);
    this.toasts = null;
    this.hud = null;
    this.inited = false;
    this.isTouch = false;
    this.reduceMotion = false;
    this.promptTimer = 0;
    this.lastPrompt = null;
    this.hotkeyGrace = 0;
    this.soulSnapshot = null;
    this.mindSnapshot = null;
    this.gains = new Map(); // itemId -> { qty, at } for merged pickup toasts
    this.invDirty = false;
    this.thinkPoll = 0;
    this.explicitThinking = false;
    this.lastCs = 'together';
    this.lastCompanionReason = '';
    this.pendingSpeech = []; // her unprompted lines, waiting to join the chat
    this.heard = null; // her words while a request runs (see ask)
    this.heardNow = [];
  }

  // ---------- setup ----------

  init() {
    if (this.inited) return;
    this.inited = true;
    const g = this.game;
    const root = this.root;
    root.classList.add('ui');

    this.hud = new Hud(this);
    this.toasts = new Toasts(this);
    // Notices (round 16): the log of every notice, saved with the game as a plugin of its own.
    safe(() => g.plugins?.register?.(noticesPlugin(this)));
    this.mind = new MindPanel(this);
    this.people = new PeoplePanel(this); // People (round 14b, DESIGN §34.5): the Mind's place in play
    this.dialog = new DialogPanel(this);
    this.inventory = new InventoryPanel(this);
    this.chest = new ChestPanel(this);
    this.settings = new SettingsPanel(this);
    // The way to the player's bed (Menu → Home; asking anyone where it is): home_pointer.js.
    this.homePointer = new HomePointer(g, this);
    this.title = new TitleScreen(this);
    this.touch = new TouchControls(this);
    this.village = new VillageUI(this);
    this.lifeView = new VillageLifePanel(this); // "Hearthvale today" (DESIGN §28)
    this.coach = new Coach(this); // the magic lessons
    this.fader = new Fader();
    this.vignette = new Vignette();
    this.modalLayer = h('div', { class: 'modal-layer', hidden: true });
    this.backdrop = h('div', { class: 'modal-backdrop' });
    // A tap outside a panel closes it, the same as its ✕ (DESIGN r8: everything that
    // opens closes the same way). Her diary page asks for a button press instead.
    this.backdrop.addEventListener('click', () => {
      const top = this.top();
      if (!top || top.id === 'diary' || top.noOutsideClose) return;
      // A question (the new-game warning, a reset) treats a tap outside as "no".
      if (top.id === 'confirm') top.noBtn?.click();
      else this.leave(top);
    });
    this.modalLayer.append(this.backdrop);

    // Keep the chat's thinking indicator honest even if only the brain's busy flag says so.
    const chat = this.chat;
    const rawSetThinking = chat.setThinking.bind(chat);
    chat.setThinking = (on) => {
      this.explicitThinking = !!on;
      rawSetThinking(on);
    };

    root.append(
      h('div', { class: 'layer layer-fx' }, this.vignette.lowEl, this.vignette.flashEl),
      h('div', { class: 'layer layer-touch' }, this.touch.build()),
      h('div', { class: 'layer layer-hud' }, this.hud.el),
      h('div', { class: 'layer layer-chat' }, this.chat.mount()),
      h('div', { class: 'layer layer-toasts' }, this.toasts.el),
      h('div', { class: 'layer layer-coach' }, this.coach.build()),
      h('div', { class: 'layer layer-title' }, this.title.build()),
      h('div', { class: 'layer layer-modal' }, this.modalLayer),
      h('div', { class: 'layer layer-fade' }, this.fader.el),
    );

    this.applyMotion();
    this.setTouch(isTouchDevice());
    // Interface size with a mouse (ui_scale.js): again when the window or the setting changes.
    applyUiZoom(this);
    window.addEventListener('resize', () => applyUiZoom(this));
    this.bindDom();
    this.bindBus();
    this.village.bind();
    this.coach.bind();
    this.watchKeyboard();

    const rt = g.runtime;
    const onCaps = () => {
      this.chat.attachDictation(rt?.dictation || null);
      if (this.dialog.isOpen()) this.dialog.attachDictation(rt?.dictation || null);
      if (this.settings.isOpen()) this.settings.render();
      this.chat.refreshHeader();
    };
    rt?.onChange?.(onCaps);
    onCaps();
  }

  bindDom() {
    const root = this.root;
    // Keyboard handling that must run before the game's input (capture phase).
    window.addEventListener(
      'keydown',
      (e) => {
        const t = e.target;
        if (e.key === 'Escape' && isTextTarget(t) && t !== this.chat.field) {
          t.blur();
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // The god's opening (round 18): nothing opens over it; its own keys go on or skip.
        if (this.game.godView?.opening) return;
        // Tab toggles Lyra's mind in play; inside other panels it moves focus as usual.
        if (e.code === 'Tab' && this.game.state === 'playing' && !isTextTarget(t)) {
          const top = this.top();
          if (!top || top === this.mind.panel || (this.people && top === this.people.panel)) e.preventDefault();
          else {
            e.stopPropagation();
            return;
          }
        }
        if (this.dialog.isOpen() && this.top() === this.dialog.panel && !isTextTarget(t) && this.dialog.handleKey(e)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        // L listens in on a conversation nearby (§19.3).
        if (e.code === 'KeyL' && !isTextTarget(t) && this.village.handleKey(e)) {
          e.preventDefault();
          e.stopPropagation();
        }
        // N: the map of the world (§32.3).
        if (e.code === 'KeyN' && !godEye(this.game) && !e.ctrlKey && !e.metaKey && !e.altKey && !isTextTarget(t) && this.game.state === 'playing') {
          const top = this.top();
          if (!top || top === this.worldMap?.panel) {
            e.preventDefault();
            e.stopPropagation();
            this.openMap();
          }
        }
        // V: Hearthvale today, the village's day and its troubles (§28).
        if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTextTarget(t) && this.game.state === 'playing') {
          const top = this.top();
          if (!top || top === this.lifeView.panel) {
            e.preventDefault();
            e.stopPropagation();
            this.openVillageLife();
          }
        }
        // H: Notices (round 16, DESIGN §24) — except while you are down: then H is the call for
        // help and goes on, untouched, to the fall's own screen (death_view.js), as in Version 12.
        this.onNoticesKey(e);
      },
      true,
    );
    // Enter or Space on a panel's button presses that button and nothing else: the game's
    // input must not also hear "talk" or "attack" (Resume would open the chat).
    this.modalLayer.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !isTextTarget(e.target) && e.target.closest?.('button, summary, [role=tab], [role=radio], input, select, a')) e.stopPropagation();
    });
    // HUD and touch buttons should never keep keyboard focus (Space would re-press them).
    for (const el of [this.hud.el, this.touch.el]) el.addEventListener('mousedown', (e) => e.target.closest?.('button') && e.preventDefault());
    // On window, not the UI root: taps on the game canvas must close popovers too.
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch' && !this.isTouch) this.setTouch(true);
        this.hud.outsidePointer(e.target);
        this.noteWorldDown(e);
      },
      true,
    );
    window.addEventListener('pointerup', (e) => this.noteWorldUp(e), true);
    window.addEventListener('pointercancel', () => (this.worldDown = null), true);
    this.watchBack();
    root.addEventListener('click', (e) => {
      const b = e.target.closest?.('button');
      if (b && !b.disabled && !b.classList.contains('tbtn')) this.game.audio?.play('ui_click', { volume: 0.8 });
    });
    root.addEventListener('contextmenu', (e) => {
      if (!isTextTarget(e.target)) e.preventDefault();
    });
    // No pinch zoom on the game surface (iOS gestures and multi-finger moves).
    root.addEventListener('gesturestart', (e) => e.preventDefault());
    root.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length > 1 && e.cancelable) e.preventDefault();
      },
      { passive: false },
    );
    window.addEventListener('touchstart', () => this.setTouch(true), { once: true, passive: true });
    // Sound may only start inside a user gesture: unlock on the first one of any kind.
    const unlock = () => {
      this.game.audio?.unlock?.();
      if (this.game.audio?.unlocked || !this.game.audio) {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    try {
      window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', () => this.applyMotion());
    } catch {
      /* older browsers */
    }
  }

  // ---------- closing things the same way everywhere ----------

  // A tap on the world (not a drag on the move stick) closes the chat, the way a tap
  // outside any panel closes it.
  isWorldTarget(t) {
    if (!t || !t.closest) return false;
    if (t === this.game.canvas || t.tagName === 'CANVAS') return !t.closest('.panel, .chat');
    return !!t.closest('.stick-zone');
  }

  noteWorldDown(e) {
    // A click that landed on someone (input's pick took it, and may have just opened the
    // chat to them) is not a click outside the chat: on release it must not close it.
    this.worldDown = !e.defaultPrevented && this.chat.isOpen() && !this.stack.length && this.isWorldTarget(e.target) ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() } : null;
  }

  noteWorldUp(e) {
    const d = this.worldDown;
    this.worldDown = null;
    if (!d || d.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (moved < 12 && performance.now() - d.at < 450 && this.chat.isOpen()) this.chat.close();
  }

  // The phone's back gesture (and a browser's back button) closes what is open, one
  // thing at a time. One guard entry is kept in the page's history while anything is
  // open; the page never steps back through history itself.
  watchBack() {
    if (typeof window === 'undefined' || !window.history?.pushState) return;
    window.addEventListener('popstate', () => {
      this.guarded = false;
      const open = this.stack.length || this.chat.isOpen();
      if (!open) return;
      if (this.stack.length) this.closeTop();
      else this.chat.close();
      if (this.stack.length || this.chat.isOpen()) this.armBack();
    });
  }

  armBack() {
    if (this.guarded) return;
    try {
      if (window.history.state?.hearthlight) {
        this.guarded = true;
        return;
      }
      window.history.pushState({ hearthlight: 1 }, '');
      this.guarded = true;
    } catch {
      /* a sandboxed page without history: Esc and ✕ still close */
    }
  }

  // ✕ or a tap outside: leave this place. A panel opened from the menu goes back to
  // play (the menu was only the way in); "‹ Menu" in its header goes back to the menu.
  leave(panel) {
    if (!panel) return;
    const i = this.stack.indexOf(panel);
    if (i < 0) return;
    const below = this.stack[i - 1];
    this.closeModal(panel);
    if (below && below.id === 'pause' && this.top() === below) this.closeModal(below, true);
  }

  // A phone's on-screen keyboard covers the bottom of the page without resizing it.
  // --kb (on the UI root) says how much it covers, so panels and the chat can rise
  // above it while a text field has focus.
  watchKeyboard() {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = this.root;
    let last = -1;
    const apply = () => {
      const typing = isTextTarget(document.activeElement);
      const kb = typing ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      const open = kb > 80;
      const v = open ? kb : 0;
      if (v === last) return;
      last = v;
      root.style.setProperty('--kb', `${v}px`);
      root.classList.toggle('kb-open', open);
    };
    vv.addEventListener('resize', apply);
    vv.addEventListener('scroll', apply);
    window.addEventListener('focusin', () => requestAnimationFrame(apply));
    window.addEventListener('focusout', () => setTimeout(apply, 60));
    apply();
  }

  bindBus() {
    const g = this.game;
    const bus = g.bus;
    const isPlayer = (e) => e && (e === g.player || e.id === 'player');
    const isLyra = (e) => e && (e === g.companion || e.id === 'lyra');
    const lyraName = () => g.settings?.companionName || g.companion?.name || 'Lyra';
    // Lyra's news reaches the screen only while she walks with you or is near (round 14b,
    // DESIGN §34.3: nothing of hers is pinned on screen when she is not with you).
    const lyraHere = () => this.lyraWithYou() || this.nearPlayer(g.lyra || g.companion, 16);
    const isHolder = (e) => !!e && !!holderOf(g) && (e === holderOf(g) || e.id === holderOf(g)?.id);

    bus.on('entity_added', ({ entity }) => {
      // A fresh companion carries her default soul: remember it for "restore default".
      if (entity?.id === 'lyra' && entity.mind && !this.soulSnapshot) {
        this.soulSnapshot = clone(entity.mind.soul);
        this.mindSnapshot = safe(() => JSON.stringify(entity.mind.serialize()));
      }
    });

    bus.on('game_start', ({ loaded }) => this.onGameStart(!!loaded));
    // You fall: Notices closes (the fall's own screen is the one thing to see then).
    bus.on('fallen', (p) => p?.entity === g.player && this.closeNotices());

    bus.on('quest', (q) => {
      if (g.god?.active) return; // the stranger's quest is not the god's (round 18)
      const text = q?.text || '';
      this.hud?.setQuest(text);
      const done = q?.stage === 'waygate' || q?.stage === 6;
      this.toast(text, 'quest', { title: done ? 'Quest complete' : q?.title || 'New objective' });
      g.audio?.play('quest');
    });

    bus.on('damage', (d) => {
      // (A blow a ward caught whole leaves no wound to flash.)
      if (isPlayer(d?.target) && !(d.absorbed > 0 && !(d.amount > 0))) {
        const max = d.target.maxHp || 60;
        this.vignette.hit(Math.min(0.65, ((Number(d.amount) || 1) / max) * 4));
      }
    });

    bus.on('level_up', ({ entity, level }) => {
      if (isPlayer(entity)) this.toast(`Level ${level}! You feel stronger and steadier.`, 'good', { title: 'Level up' });
      else if (isLyra(entity) && lyraHere()) this.toast(`${lyraName()} reached level ${level}. Her bolts burn brighter.`, 'lyra');
    });

    bus.on('item_gained', (p) => {
      if (!isPlayer(p?.actor) || !p.itemId) return;
      this.invDirty = true;
      if (p.from === 'trade' || p.from === 'chest') return;
      const now = g.time || 0;
      const acc = this.gains.get(p.itemId);
      const qty = (acc && now - acc.at < 3 ? acc.qty : 0) + (Number(p.qty) || 1);
      this.gains.set(p.itemId, { qty, at: now });
      const def = safe(() => itemName(p.itemId)) || p.itemId;
      this.toast(gainText(qty, def), 'item', { key: `gain:${p.itemId}`, iconUrl: itemIconUrl(g, p.itemId) });
    });

    bus.on('item_given', (p) => {
      this.invDirty = true;
      // Same key as pickups: a delivery that also raises item_gained shows one toast, not two.
      if (isLyra(p?.from) && isPlayer(p?.to) && p.itemId) this.toast(`${lyraName()} handed you ${itemName(p.itemId, p.qty || 1)}.`, 'item', { key: `gain:${p.itemId}`, iconUrl: itemIconUrl(g, p.itemId) });
    });
    bus.on('item_used', () => (this.invDirty = true));

    bus.on('downed', ({ entity }) => {
      // Whoever walks with you (or Lyra, near): reach them and help them up.
      if (!(isHolder(entity) || (isLyra(entity) && lyraHere()))) return;
      const name = isLyra(entity) ? lyraName() : displayName(g, entity);
      const obj = isLyra(entity) ? 'her' : 'them';
      this.toast(`${name} is down! Reach ${obj} and press ${this.isTouch ? 'the hand button' : 'E'} to help ${obj} up.`, 'warn', { key: `down:${entity?.id ?? ''}` });
    });
    // ... and once they are up again, or dead, that call no longer holds (verify-b: a finished
    // Lyra lay dead under "Lyra is down! Reach her and press E to help her up.").
    const upOrGone = (p, dead = false) => {
      const id = p?.id ?? p?.entity?.id ?? p?.target?.id ?? p?.victim?.id ?? (typeof p?.victim === 'string' ? p.victim : null);
      if (!id) return;
      this.toasts?.dismiss?.(`down:${id}`);
      // Lyra dead: her running notices about you ("will not forget this", "near her, she
      // still hears you") no longer hold either.
      if (dead && (id === LYRA_ID || id === g.companion?.id)) {
        this.toasts?.dismiss?.('companionship');
        this.toasts?.dismiss?.('deed:*');
      }
    };
    bus.on('revived', (p) => upOrGone(p));
    for (const ev of ['villager_killed', 'villager_died']) bus.on(ev, (p) => upOrGone(p, true));
    // Her village protects her (§19.7): a cry for help is news the player should see,
    // once per person while it lasts.
    const helpAt = new Map();
    bus.on('call_for_help', (p) => {
      const v = p?.victim;
      const ent = v && typeof v === 'object' ? v : safe(() => g.entities?.get?.(v));
      const id = ent?.id || (typeof v === 'string' ? v : '');
      if (!id || isPlayer(ent)) return;
      const now = g.time || 0;
      if (now - (helpAt.get(id) ?? -99) < 15) return;
      const name = isLyra(ent) || id === 'lyra' ? lyraName() : String(ent?.name || id).split(' ')[0];
      const byYou = isPlayer(p?.attacker) || p?.attacker === 'player';
      // Far from anyone, or shut in behind walls, a cry goes nowhere (DESIGN §29.4): nobody
      // comes, and nobody knows. Heard through a wall, it is a noise, not a name.
      const heard = !byYou || !g.murder?.heardBy || safe(() => g.murder.heardBy(ent, p?.severity), true);
      // Not by you: what your own eyes and ears tell you (standing rule 6), or nothing.
      if (!byYou) {
        const t = helpCryText(g, { ...p, victim: ent });
        if (!t) return;
        helpAt.set(id, now);
        this.toast(t, 'warn', { key: `help:${id}` });
        return;
      }
      helpAt.set(id, now);
      const text = !byYou ? `${name} is shouting for help!` : heard === 'muffled' ? `${name} cries out. Someone outside the walls may have heard something.` : heard ? `${name} is shouting for help, and the village is coming.` : `${name} cries out. Nobody is near enough to hear.`;
      this.toast(text, 'warn', { key: `help:${id}` });
    });
    bus.on('revived', ({ entity, by }) => {
      if (!(isHolder(entity) || (isLyra(entity) && lyraHere()))) return;
      const name = isLyra(entity) ? lyraName() : displayName(g, entity);
      this.toast(isPlayer(by) ? `You helped ${name} back to ${isLyra(entity) ? 'her' : 'their'} feet.` : `${name} is back on ${isLyra(entity) ? 'her' : 'their'} feet.`, 'good');
    });

    // Work she took on for you is news; her own work, on her own day, is her business.
    bus.on('job_done', (p) => {
      if (!isLyra(p?.actor) || p.own) return;
      const name = this.jobLabel(p.job);
      this.toast(`${lyraName()} finished: ${name.toLowerCase()}.`, 'lyra');
    });
    bus.on('job_failed', (p) => {
      // A job stopped on purpose (asked, or for something else) needs no notice.
      if (!isLyra(p?.actor) || p.own || p.stopped) return;
      if (p.reason) this.toast(String(p.reason), 'lyra', { title: `${lyraName()} gave up on ${this.jobLabel(p.job).toLowerCase()}` });
    });

    // Her diary page shows in the morning only if she slept under your roof (she walks with
    // you and woke near you) and the page is hers to share; otherwise it waits, closed, on her
    // People page. A page shown is marked read (people_view.js shows read pages).
    bus.on('player_wake', (p) => {
      const r = p?.reflection;
      const diary = r?.diary;
      const text = typeof diary === 'string' ? diary : diary?.text;
      if (!text) return;
      const day = diary?.day ?? Math.max(1, (p.day || 2) - 1);
      if (!this.lyraSleptNear() || diary?.private) return;
      setTimeout(() => {
        if (this.showDiary({ day, text }) !== false) this.markDiaryRead(day);
      }, 900);
    });

    bus.on('conversation', (c) => {
      const lines = Array.isArray(c?.lines) ? c.lines : [];
      if (!lines.length || !lyraHere()) return;
      const other = isLyra(c.a) ? c.b : c.a;
      const nameOf = (sp) => {
        if (sp && typeof sp === 'object') return sp.name || '…';
        if (sp === 'lyra') return lyraName();
        if (sp === 'npc') return other?.name?.split(' ')[0] || 'Them';
        return safe(() => g.entities.get(sp)?.name?.split(' ')[0]) || String(sp || '…');
      };
      this.chat.addOverheard(`${lyraName()} talked with ${other?.name || 'someone'}`, lines.map((l) => ({ name: nameOf(l.speaker), text: l.text || '' })));
    });

    // ----- whoever walks with you (§34.1) -----
    // The slot changes hands: the HUD redraws; a villager coming or going is news (Lyra's own
    // comings and goings are told by onCompanionship, in her words).
    const WHY_HOME = { night: 'has gone home for the night', hurt: 'has gone home to mend', fear: 'will not walk with you after what they saw', gone: 'will not walk with you any more', opinion: 'has had enough and gone home', grievance: 'has gone home, still wronged', work: 'has gone back to work', dismissed: 'has gone home', replaced: 'has gone home', left: 'has gone their own way', downed: 'is being looked after; they will not walk with you today' };
    bus.on('companion_changed', (p) => {
      this.hud?.refreshCompanion(true);
      this.people?.markDirty?.();
      const ent = (id) => (id ? safe(() => (id === 'lyra' ? g.lyra || g.companion : g.entities.get(id))) : null);
      const to = ent(p?.to);
      const from = ent(p?.from);
      if (to && !isLyra(to)) this.toast(`${displayName(g, to)} walks with you now.`, 'good', { key: 'companion' });
      else if (from && !isLyra(from) && p?.why !== 'died') this.toast(`${displayName(g, from)} ${WHY_HOME[p?.why] || 'has gone home'}.`, p?.why === 'fear' || p?.why === 'gone' ? 'warn' : 'info', { key: 'companion' });
    });

    // ----- Lyra's own will (§16) -----
    bus.on('companionship_changed', (p) => this.onCompanionship(p || {}));
    bus.on('request_evaluated', (p) => {
      const v = p?.verdict;
      if (v && v.decision && !ACCEPTED.has(v.decision)) this.hud?.flashRefusal();
      this.hud?.refreshCompanion(true);
      this.mind?.markDirty('you');
      this.people?.markDirty?.();
    });
    bus.on('deed', (p) => {
      this.hud?.refreshCompanion(true);
      this.mind?.markDirty('you');
      this.people?.markDirty?.();
      const sev = Number(p?.severity) || 0;
      if (Math.abs(sev) < 2) return;
      const label = deedLabel(p?.deed);
      // Deed texts are her own words about you.
      const text = String(p?.text || '').trim();
      const body = text ? `${label}: “${text}”` : `${label}.`;
      if (sev > 0) this.toast(body, 'lyra', { title: `${lyraName()} noticed`, key: `deed:${p?.deed}` });
      else this.toast(body, 'warn', { title: sev <= -5 ? `${lyraName()} will not forget this` : `${lyraName()} saw that`, key: `deed:${p?.deed}` });
    });
    bus.on('promise', (p) => {
      this.mind?.markDirty('you');
      this.people?.markDirty?.();
      const text = truncate(String(p?.text || '').trim(), 120);
      if (!text) return;
      if (p.state === 'kept') this.toast(text, 'good', { title: p.by === 'player' ? 'You kept your word' : `${lyraName()} kept her word` });
      else if (p.state === 'broken') this.toast(text, 'warn', { title: p.by === 'player' ? 'You broke your word' : `${lyraName()} broke her word` });
      else this.toast(text, 'lyra', { title: p.by === 'player' ? 'You promised' : `${lyraName()} promised` });
    });
    bus.on('plan_changed', () => this.mind?.markDirty('now'));
    // What she says aloud to you on her own (announcements, requests, warnings) also
    // lands in the chat. Replies reach the chat through the brain; waiting a moment
    // lets those arrive first, so the same line is never shown twice.
    bus.on('speech', (p) => {
      if (!isLyra(p?.speaker) || !p.text) return;
      if (this.heard) {
        this.heard.push(String(p.text));
        return;
      }
      if (g.state !== 'playing') return;
      // Her own lines join the chat while she walks with you, or the chat is on her.
      if (!this.lyraWithYou() && !(this.chat.isOpen() && this.chat.target === 'lyra') && !this.nearPlayer(p.speaker, 12)) return;
      const kind = p.kind || 'say';
      if (kind === 'bark' || kind === 'whisper') return;
      if (p.target && !isPlayer(p.target)) return;
      if (this.pendingSpeech.length >= 6) this.pendingSpeech.shift();
      this.pendingSpeech.push({ text: String(p.text), at: g.time || 0 });
    });

    bus.on('relationship_changed', (p) => {
      this.mind?.markDirty('people');
      if (p?.personId === 'player') {
        this.mind?.markDirty('you');
      this.people?.markDirty?.();
        this.hud?.refreshCompanion(true);
      }
    });
    bus.on('memory_added', () => {
      this.mind?.markDirty('memories');
      this.people?.markDirty?.();
    });
    // The village's social life changes what the People tab shows (§19.3).
    for (const ev of ['village_talk', 'rumor', 'bond_changed']) bus.on(ev, () => this.mind?.markDirty('people'));
    bus.on('settings_changed', ({ key }) => {
      if (key === 'reduceMotion') this.applyMotion();
      if (key === 'uiSize') applyUiZoom(this);
      if (key === 'companionName' || key === 'brain') {
        this.chat.refreshHeader();
        this.title?.refreshMindLine();
      }
    });
  }

  onGameStart(loaded) {
    const g = this.game;
    this.title?.hide();
    if (g.god?.active && g.god.living) {
      // Step 6 (DESIGN §48): a save made in a body goes on in it, with the stranger's HUD.
      this.onLiving();
      if (loaded) this.toast(`You wake in ${g.god.living.short || g.god.living.name}'s body. ${g.clock?.fullString?.() || ''}`.trim(), 'info');
      return;
    }
    if (g.god?.active) {
      // The god's screen is its own (src/god/view.js): no stranger's HUD, chat or welcome.
      this.root.classList.add('in-game', 'god-mode');
      this.hud?.show(false);
      this.hotkeyGrace = 0.3;
      if (loaded) this.toast(`The shrine remembers. ${g.clock?.fullString?.() || ''}`.trim(), 'info');
      this.syncInputEnabled();
      return;
    }
    this.hud?.show(true);
    this.root.classList.add('in-game');
    this.hotkeyGrace = 0.3;
    // A loaded save may have replaced the soul; the fresh one was captured at entity_added.
    const qp = safe(() => g.plugins?.get?.('quest'));
    const objective = safe(() => qp?.objective?.(g.plugins.ctx)) || '';
    this.hud?.setQuest(objective);
    const name = g.settings?.companionName || g.companion?.name || 'Lyra';
    const state = companionshipOf(g);
    this.lastCs = state;
    if (loaded) this.toast(`Welcome back. ${g.clock?.fullString?.() || ''}`.trim(), 'info');
    else this.toast(`Welcome to Hearthvale. ${name} walks with you, for her own reasons.`, 'info');
    if (!this.chat.messages.length) {
      const intro =
        state === 'gone'
          ? `${name} has cut you out of her life. She is still in Hearthvale, with her own people, and keeps out of your way. You can still speak to her; what she answers is up to her.`
          : `${name} travels with you because she chooses to. Talk to her about anything, or ask her for help in plain words; she decides what she does.`;
      this.chat.addMessage({ from: 'system', text: intro });
    }
    this.hud?.refreshCompanion(true);
    this.chat.setGone(state === 'gone');
    this.syncInputEnabled();
  }

  // Step 6 (DESIGN §48): the god lives in a body now. The stranger's HUD, keys and panels
  // come back, in their skin; the god's own screen is gone (view.js hides it).
  onLiving() {
    const g = this.game;
    this.title?.hide();
    this.root.classList.remove('god-mode');
    this.root.classList.add('in-game', 'god-living');
    this.hud?.show(true);
    this.hotkeyGrace = 0.3;
    safe(() => this.hud?.setQuest(`Live as ${String(g.god?.living?.name || 'them').split(' ').filter((w) => !/^(Captain|Mother|Sister|Brother|Old|Master)$/.test(w))[0] || 'them'}. Nobody must know.`));
    safe(() => this.hud?.refreshCompanion?.(true));
    this.syncInputEnabled();
  }

  setTouch(on) {
    if (this.isTouch === !!on) return;
    this.isTouch = !!on;
    this.root.classList.toggle('is-touch', this.isTouch);
    applyUiZoom(this);
  }

  applyMotion() {
    this.reduceMotion = !!this.game.settings?.reduceMotion || prefersReducedMotion();
    this.root.classList.toggle('reduce-motion', this.reduceMotion);
  }

  // ---------- panels ----------

  top() {
    return this.stack[this.stack.length - 1] || null;
  }

  // The map of the world: what you have walked, places, bosses heard of (§32.3).
  openMap() {
    try {
      if (!this.worldMap) this.worldMap = new WorldMap(this);
      this.worldMap.toggle();
    } catch (err) {
      console.warn('[ui] the map failed', err);
    }
  }

  // Hearthvale today: who is missing, who has a problem, everyone's errands (§28).
  openVillageLife() {
    try {
      this.lifeView?.toggle();
    } catch (err) {
      console.warn('[ui] village view failed', err);
    }
  }

  openModal(panel) {
    if (!panel || this.stack.includes(panel)) return;
    const g = this.game;
    this.hud?.closeJobs();
    this.hud?.closeRadial();
    this.touch?.reset();
    const below = this.top();
    this.stack.push(panel);
    this.modalLayer.append(panel.el);
    this.modalLayer.hidden = false;
    this.root.classList.add('modal-open');
    panel.closeBtn?.addEventListener('click', () => this.leave(panel));
    // Opened from the menu: a "‹ Menu" button goes back there (✕ goes back to play).
    if (below?.id === 'pause' && panel.id !== 'confirm' && panel.head && !panel.backBtn) {
      const back = h('button', { type: 'button', class: 'btn btn-ghost panel-back', title: 'Back to the menu', 'aria-label': 'Back to the menu' }, h('span', { class: 'panel-back-chev', 'aria-hidden': 'true', text: '‹' }), h('span', { text: 'Menu' }));
      back.addEventListener('click', () => this.closeModal(panel));
      panel.backBtn = back;
      panel.head.prepend(back);
      panel.el.classList.add('from-menu');
    }
    this.armBack();
    this.syncPause();
    this.syncInputEnabled();
    g.audio?.play('ui_open');
    g.bus?.emit('ui_open', { panel: panel.id });
    requestAnimationFrame(() => {
      if (!this.stack.includes(panel) || this.isTouch) return;
      const focusable = panel.el.querySelector('.panel-body button, .panel-body input, .panel-foot button');
      (focusable || panel.closeBtn)?.focus?.({ preventScroll: true });
    });
  }

  closeModal(panel, silent = false) {
    const i = this.stack.indexOf(panel);
    if (i < 0) return;
    this.stack.splice(i, 1);
    panel.el.remove();
    try {
      panel.onClose?.();
    } catch (err) {
      console.warn('[ui] panel close failed', err);
    }
    if (!this.stack.length) {
      this.modalLayer.hidden = true;
      this.root.classList.remove('modal-open');
    }
    this.syncPause();
    this.syncInputEnabled();
    if (!silent) this.game.audio?.play('ui_close');
    this.game.bus?.emit('ui_close', { panel: panel.id });
  }

  closeTop() {
    const top = this.top();
    if (!top) return false;
    if (top.id === 'confirm') top.noBtn?.click();
    else this.closeModal(top);
    return true;
  }

  closeAll() {
    while (this.stack.length) this.closeModal(this.top(), true);
  }

  syncPause() {
    this.game.paused = this.stack.some((p) => p.pauses);
  }

  syncInputEnabled() {
    const inp = this.game.input;
    if (!inp) return;
    // A god game (DESIGN §43): the god has no body to move or weave with; its own view
    // (src/god/view.js) reads the keys and the mouse.
    const on = !godEye(this.game) && !this.chat.typing && this.stack.length === 0;
    if (inp.enabled !== on) {
      inp.enabled = on;
      if (!on) this.touch?.reset();
    }
  }

  isModalOpen() {
    return this.stack.length > 0;
  }

  confirm({ title, text, yes = 'Yes', no = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      const panel = makeConfirm({ title, text, yes, no, danger });
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        this.closeModal(panel, true);
        resolve(v);
      };
      panel.yesBtn.addEventListener('click', () => finish(true));
      panel.noBtn.addEventListener('click', () => finish(false));
      panel.onClose = () => {
        if (!done) {
          done = true;
          resolve(false);
        }
      };
      this.openModal(panel);
      requestAnimationFrame(() => (danger ? panel.noBtn : panel.yesBtn).focus({ preventScroll: true }));
    });
  }

  // ---------- talking (round 14b T-1, DESIGN §33.3; decision D4) ----------

  // T, Enter, pad Y and the Talk buttons: the chat, to whoever is nearest in front of you
  // (facing first), or to everyone nearby (saying it aloud) when nobody is. Never to Lyra
  // by default when she is not the one in front of you.
  talkToNearest() {
    if (!this.inited || !this.chat?.mounted) return false;
    const g = this.game;
    let e = null;
    try {
      e = nearestTalkTarget(g);
    } catch {
      e = null;
    }
    const id = e ? (e === g.companion ? LYRA_ID : e.id) : NEAR;
    if (!this.chat.selectTarget(id, { from: 'talk' })) this.chat.selectTarget(NEAR, { from: 'talk' });
    this.chat.open(!this.isTouch);
    this.game.bus?.emit?.('talk_opened', { to: this.chat.target, how: 'nearest' });
    return true;
  }

  // The chat, to one person by id ('lyra' for Lyra): the dialog, the People view, the phone's
  // "Talk to Bram" button, E on someone running from you. False when they cannot hear you
  // (the reason is said as a toast: a body, never a feeling).
  talkTo(id) {
    if (!this.inited || !this.chat?.mounted || !id) return false;
    if (!this.chat.selectTarget(id, { from: 'talk' })) return false;
    if (this.dialog?.isOpen?.()) this.dialog.close();
    this.chat.open(!this.isTouch);
    this.game.bus?.emit?.('talk_opened', { to: this.chat.target, how: 'person' });
    return true;
  }

  // A letter from the bag (round 14b T-5): a paper panel, closable.
  openLetter(itemId = 'lyra_letter') {
    if (!this.inited) return false;
    const panel = buildLetterPanel(this.game, itemId);
    if (!panel) return false;
    this.openModal(panel);
    this.game.bus?.emit?.('letter_read', { itemId });
    return true;
  }

  openDialog(npc) {
    if (!this.inited || !npc) return;
    this.chat.close();
    this.dialog.open(npc);
  }

  closeDialog() {
    this.dialog?.close();
  }

  // People (round 14b, DESIGN §34.5): you and each person, opened at `who` ('you', 'lyra',
  // a villager's id), else at whoever walks with you, else at You. The panel is
  // people_panel.js when it is built in, else Lyra's Mind panel.
  openPeople(who = null) {
    if (!this.inited) return;
    // The god game, step 6: the stranger's People (how Hearthvale sees "you", asking someone
    // along) is not the life you wear. Talk to them as the one you are (T).
    if (this.game.god?.living) {
      this.toast(`You know these people as ${this.game.god.living.short || 'they'} did. Talk to them (T).`, 'info');
      return;
    }
    const top = this.top();
    const panel = this.people || this.mind;
    if (top && top !== panel.panel && top.id !== 'pause') this.closeModal(top, true);
    const id = who || holderOf(this.game)?.id || 'you';
    if (this.people) this.people.open(id);
    else this.mind.open(id === 'you' ? 'you' : id === 'lyra' ? 'now' : 'people');
  }

  togglePeople() {
    const panel = this.people || this.mind;
    if (panel.isOpen()) panel.close();
    else this.openPeople();
  }

  // The old name, kept for scripts (playtest, ui3_check): Lyra's Mind panel at a tab. In play
  // nothing opens it any more (Tab, M, the card and the menu open People); it has no Soul or
  // Data tab and edits nothing.
  openMind(tab = 'now') {
    if (!this.inited) return;
    const top = this.top();
    if (top && top !== this.mind.panel && top.id !== 'pause') this.closeModal(top, true);
    this.mind.open(tab);
  }

  toggleMind() {
    this.togglePeople();
  }

  openInventory() {
    if (!this.inited || !this.game.player) return;
    const top = this.top();
    if (top && top !== this.inventory.panel && top.id !== 'pause') this.closeModal(top, true);
    this.inventory.open();
  }

  toggleInventory() {
    if (this.inventory.isOpen()) this.inventory.close();
    else this.openInventory();
  }

  openChest(chest) {
    if (!this.inited) return;
    this.chest.open(chest);
  }

  // `tab`: 'game' | 'controls' | 'sound' | 'minds' | 'display' (the last one by default).
  openSettings(tab) {
    if (!this.inited) return;
    this.settings.open(tab);
  }

  // Mark the way to the player's bed (reason: 'menu', 'lyra', a villager's id). -> bool
  showHome(reason = 'asked') {
    return !!this.homePointer?.show(reason);
  }

  openPause() {
    if (!this.inited || this.game.state !== 'playing') return;
    if (this.stack.some((p) => p.id === 'pause')) return;
    this.chat.close();
    this.openModal(buildPause(this));
  }

  // H on a computer (the capture-phase key listener). Opens or closes Notices when nothing
  // else is open; does nothing at all (no preventDefault, no stopPropagation) while the
  // player is down, so H reaches the call for help. -> true when it took the key.
  onNoticesKey(e) {
    if (e.code !== 'KeyH' || e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTextTarget(e.target)) return false;
    if (!noticesAllowed(this.game)) return false;
    const top = this.top();
    if (top && top.id !== 'notices') return false;
    e.preventDefault();
    e.stopPropagation();
    this.openNotices();
    return true;
  }

  // The bell in the corner, and H: open Notices, or close it when it is open. Never while
  // the player is down (H and E then call for help; the bell steps aside).
  openNotices() {
    if (!this.inited) return false;
    const prev = this.stack.find((p) => p.id === 'notices');
    if (prev) {
      this.closeModal(prev);
      return false;
    }
    if (!noticesAllowed(this.game)) return false;
    this.openModal(buildNotices(this));
    return true;
  }

  closeNotices() {
    const prev = this.stack?.find((p) => p.id === 'notices');
    if (prev) this.closeModal(prev, true);
    return !!prev;
  }

  showSign(title, text) {
    if (!this.inited) return;
    const prev = this.stack.find((p) => p.id === 'sign');
    if (prev) this.closeModal(prev, true);
    const panel = buildSign(title, text);
    panel.foot.append(h('button', { type: 'button', class: 'btn btn-ember', text: 'Close', onclick: () => this.closeModal(panel) }));
    this.openModal(panel);
  }

  // The brain may show the page itself while she reflects; the wake event offers it
  // again. One page opens once.
  showDiary(entry) {
    if (!this.inited || !entry?.text) return;
    const text = String(entry.text);
    const now = Date.now();
    if (this.stack.some((p) => p.id === 'diary') || (this.lastDiary && this.lastDiary.text === text && now - this.lastDiary.at < 120000)) return;
    this.lastDiary = { text, at: now };
    const panel = buildDiary(this, entry, this.village?.section());
    panel.onClose = () => this.village?.diaryClosed();
    this.openModal(panel);
    this.game.audio?.play('sleep', { volume: 0.5 });
  }

  quitToTitle() {
    this.confirm({ title: 'Quit to the title screen?', text: 'Your journey is saved first, so you can continue it later.', yes: 'Save and quit', danger: false }).then(async (yes) => {
      if (!yes) return;
      try {
        await this.game.save?.save?.('quit');
      } catch {
        /* quitting anyway */
      }
      await this.fadeOut(0.4);
      location.reload();
    });
  }

  // (Round 14b: no reset of anyone's mind from the interface: People shows a mind, it never
  // edits one. A backup is in Settings → Minds.)

  // ---------- small contract pieces ----------

  showTitle() {
    if (!this.inited) return;
    this.hud?.show(false);
    this.root.classList.remove('in-game');
    this.title.show();
  }

  toast(text, kind = 'info', opts) {
    if (!this.toasts) return null;
    if (strangerOnly(this.game, text, kind, opts)) return null;
    return this.toasts.show(text, kind, opts);
  }

  setInteractPrompt(label) {
    this.lastPrompt = label || '';
    this.hud?.setPrompt(this.lastPrompt, this.isTouch);
    this.touch?.setInteractLabel(this.lastPrompt);
  }

  fadeOut(seconds = 1) {
    if (!this.fader) return Promise.resolve();
    return this.fader.to(1, seconds, this.reduceMotion);
  }

  fadeIn(seconds = 1) {
    if (!this.fader) return Promise.resolve();
    return this.fader.to(0, seconds, this.reduceMotion);
  }

  // ---------- asking your companion (§16.4, §34.4) ----------

  // Every button on the bar is a request to whoever walks with you (game.party.ask): Lyra
  // weighs it in her own mind and consent gate; a villager answers through their duty.
  // Alone, there is nobody to ask: nothing happens and nothing is shown.
  runCommand(id) {
    if (id === 'talk') {
      this.talkToNearest();
      return;
    }
    const g = this.game;
    const h = holderOf(g);
    if (!h) return null;
    const lyra = isLyraPerson(g, h);
    if (id === 'jobs') {
      if (lyra) this.hud.openJobs(this.isTouch);
      return null;
    }
    const cmd = COMMANDS.find((c) => c.id === id);
    if (!cmd) return null;
    if (lyra) return this.ask(cmd.action, cmd.args, id);
    const r = safe(() => g.party?.ask?.(id), null) || { ok: false, message: '' };
    this.showAnswer(r, id, '', [], h);
    return r;
  }

  // Jobs are Lyra's (her Behavior has them); nobody else is asked for one.
  runJob(job, deliverTo = 'player') {
    if (!this.lyraWithYou()) return;
    this.ask('start_job', { target: deliverTo, value: job.id, amount: job.amount }, 'job');
  }

  runStopJob() {
    if (!this.lyraWithYou()) return;
    this.ask('stop_job', {}, 'stop_job');
  }

  // Is Lyra the one walking with you now (she holds the role)?
  lyraWithYou() {
    const g = this.game;
    const h = holderOf(g);
    return !!h && isLyraPerson(g, h) && !lyraDead(g);
  }

  // Within `tiles` of the player (and alive, and in the world)?
  nearPlayer(e, tiles = 12) {
    const p = this.game.player;
    if (!e || !p || e.removed || e.dead) return false;
    return Math.hypot((e.x || 0) - p.x, (e.y || 0) - p.y) <= tiles * 16;
  }

  // She slept under your roof: she walks with you, alive, and woke near you.
  lyraSleptNear() {
    const g = this.game;
    return this.lyraWithYou() && this.nearPlayer(g.lyra || g.companion, 20);
  }

  // A diary page the player has read (shown in the morning): People shows read pages whole.
  markDiaryRead(day) {
    const g = this.game;
    const d = Number(day);
    if (!Number.isFinite(d) || !g.flags) return;
    const read = Array.isArray(g.flags.diary_read) ? g.flags.diary_read : [];
    if (!read.includes(d)) g.flags.diary_read = [...read, d].slice(-200);
    this.people?.markDirty?.('lyra');
  }

  // "Ask her back" while she is apart or has left. If no plugin offers 'rejoin', the
  // question goes to her in words instead.
  askBack() {
    const g = this.game;
    if (!g.companion || companionshipOf(g) === 'gone') return;
    if (safe(() => g.actions?.has?.(REJOIN.action), false)) {
      this.ask(REJOIN.action, {}, 'rejoin');
      return;
    }
    // Without the action, her own will still answers: she weighs it, then decides.
    const will = g.companion.mind?.autonomy;
    if (typeof will?.rejoin === 'function') {
      this.heard = [];
      let r;
      try {
        const verdict = safe(() => g.companion.mind.evaluateRequest?.({ action: REJOIN.action, args: normalizeArgs({}), source: 'player' }), null);
        if (verdict?.decision && !ACCEPTED.has(verdict.decision)) r = { ok: false, refused: true, verdict, message: verdict.message || '' };
        else r = safe(() => will.rejoin({ asked: true }), null) || { ok: false, message: '' };
      } finally {
        this.heardNow = this.heard;
        this.heard = null;
      }
      this.showAnswer(r, 'rejoin', '', this.heardNow);
      return;
    }
    this.chat.open(false);
    this.chat.send(REJOIN.fallbackMessage);
  }

  // Run one request as the player and show her answer. Returns the action result.
  // `fallback` is her line when she agrees and the action gave no words of its own.
  ask(action, args = {}, kind = action, fallback = '') {
    const g = this.game;
    if (!g.companion || companionshipOf(g) === 'gone') return null;
    // Whatever she says aloud while the request runs (the brain barks an answer to HUD
    // requests) is her answer: listen, so the chat shows the same words, once.
    this.heard = [];
    let r;
    try {
      const weighed = this.weighWithoutGate(action, args);
      if (weighed?.refused) r = weighed.result;
      else {
        r = safe(() => g.actions.run(action, args, 'player'), null) || { ok: false, message: '' };
        // Her conditions ("half the wood is mine") belong with the answer.
        if (weighed?.verdict && r.verdict === undefined) r.verdict = weighed.verdict;
      }
    } finally {
      this.heardNow = this.heard;
      this.heard = null;
    }
    this.showAnswer(r, kind, fallback, this.heardNow);
    return r;
  }

  // Every order is a request (§16.4). When no consent gate is installed on the action
  // registry, the UI puts the request to her mind itself, so a "no" still means no.
  weighWithoutGate(action, args) {
    const g = this.game;
    const acts = g.actions;
    if (!acts || acts.consentGate || !safe(() => acts.has(action), false) || safe(() => acts.get?.(action)?.ungated, false)) return null;
    const mind = g.companion?.mind;
    if (typeof mind?.evaluateRequest !== 'function') return null;
    const norm = normalizeArgs(args);
    const verdict = safe(() => mind.evaluateRequest({ action, args: norm, source: 'player' }), null);
    if (!verdict || typeof verdict !== 'object' || !verdict.decision) return null;
    if (ACCEPTED.has(verdict.decision)) return { refused: false, verdict };
    const result = { ok: false, refused: true, verdict, message: verdict.message || '' };
    // "Why not?" and a coin offer in the chat refer back to this.
    safe(() => g.brain?.noteRefusal?.(action, norm, result));
    return { refused: true, verdict, result };
  }

  // The answer to a request, in the asked one's own voice: the gate's or the action's words,
  // or a fitting line of their own. A counter-offer (Lyra's) becomes a button under her reply.
  showAnswer(r, kind, fallback = '', heard = [], who = null) {
    const g = this.game;
    const lyra = !who || isLyraPerson(g, who);
    const a = requestAnswer(r, { kind, fallback, pick: lyra ? pickAck : () => '', heard });
    if (lyra) this.lyraSays(a.line, { kind: a.kind, offer: a.counter, bubble: a.bubble });
    else this.personSays(who, a.line, { kind: a.kind });
    if (a.refused) {
      this.hud?.flashRefusal();
      g.audio?.play('error', { volume: 0.45, pitch: 0.8 });
    } else if (!a.ok) g.audio?.play('error');
    this.hud?.refreshCompanion(true);
  }

  // Lyra speaks (personSays for her, with her chat's extras: offers and cited memories).
  lyraSays(text, { kind = null, offer = null, memories = null, bubble = true } = {}) {
    const g = this.game;
    this.personSays(g.lyra || g.companion, text, { kind, offer, memories, bubble });
  }

  // Someone speaks to you (round 14b, P-B4): a bubble over them, a line in their own chat
  // thread, and, when neither the chat nor they are in view, a toast with their words.
  // Lyra's toast shows only while she walks with you or the chat is on her.
  personSays(e, text, { kind = null, offer = null, memories = null, bubble = true } = {}) {
    const g = this.game;
    const line = String(text || '').trim();
    if (!line || !e) return;
    const lyra = isLyraPerson(g, e);
    // A god game (fix round 1, item 21): nobody speaks to the player as a person. What they say
    // is said aloud in the world (a bubble), never a message to you.
    if (g.god?.active && !g.god.living) {
      if (bubble && !e.removed) safe(() => g.bubbles?.say?.(e, line, { kind: 'say' }));
      return;
    }
    if (bubble && !e.removed) safe(() => g.bubbles?.say?.(e, line, { kind: 'say' }));
    else if (lyra) safe(() => g.saidToday?.quote?.('lyra', line, 'chat')); // said all the same (DESIGN §23.1)
    if (lyra) this.chat.addMessage({ from: 'lyra', text: line, kind, offer, memories });
    else this.chat.addMessage({ to: e.id, from: 'npc', text: line, seen: this.nearPlayer(e, 12) });
    const chatOnThem = this.chat.isOpen() && this.chat.target === (lyra ? 'lyra' : e.id);
    if (lyra && !this.lyraWithYou() && !chatOnThem) return;
    // A panel covers the world (and the bubble); off-screen they cannot be seen either.
    if (this.stack.length || (!chatOnThem && !this.personInView(e))) this.toast(line, lyra ? 'lyra' : 'info', { title: displayName(g, e) });
  }

  personInView(e) {
    const cam = this.game.camera;
    if (!e || e.removed || !cam) return false;
    const vw = cam.vw || 0;
    const vh = cam.vh || 0;
    return e.x >= cam.x && e.x <= cam.x + vw && e.y >= cam.y && e.y <= cam.y + vh;
  }

  lyraInView() {
    const g = this.game;
    return this.personInView(g.lyra || g.companion);
  }

  // Where she stands with the player changed: the HUD, the chat and a toast say so.
  onCompanionship(p) {
    const g = this.game;
    if (g.god?.active) return; // nobody walks with a god (DESIGN §43)
    const state = companionshipOf(g);
    // Back by her own plans for a moment while someone else walks with you: the party sends
    // her on her way again at once (party.bouncing), so there is no return to announce.
    if (safe(() => g.party?.bouncing?.(state), false)) {
      this.hud?.refreshCompanion(true);
      return;
    }
    const name = g.settings?.companionName || g.companion?.name || 'Lyra';
    this.hud?.refreshCompanion(true);
    this.mind?.markDirty('you');
      this.people?.markDirty?.();
    this.chat.setGone(state === 'gone');
    if (state === this.lastCs) return;
    this.lastCs = state;
    const reason = String(p.reason || companionshipReason(g.companion?.mind) || '').trim();
    this.lastCompanionReason = reason;
    const head = (STATE_LINES[state] || STATE_LINES.together)(name);
    this.chat.addMessage({ from: 'system', kind: 'state', text: head, note: reason, state });
    const kind = state === 'together' ? 'good' : state === 'apart' ? 'lyra' : 'warn';
    this.toast(reason || head, kind, { title: reason ? head : companionshipLabel(state), key: 'companionship' });
    g.audio?.play(state === 'together' ? 'magic' : state === 'apart' ? 'ui_open' : 'sleep', { volume: 0.7 });
  }

  jobLabel(job) {
    const id = typeof job === 'string' ? job : job?.id || job?.job || job?.type || '';
    return JOBS.find((j) => j.id === id)?.label || String(id || 'her job').replace(/_/g, ' ');
  }

  // ---------- per-step ----------

  update(dt) {
    if (!this.inited) return;
    const g = this.game;
    if (this.hotkeyGrace > 0) this.hotkeyGrace -= dt;
    if (g.state === 'playing') this.handleHotkeys();
    else if (this.stack.length && g.input?.uiPressed('menu')) {
      // On the title screen Esc closes Settings and How to play too.
      g.input.consume('menu');
      this.closeTop();
    }
    this.hud.update(dt);
    this.homePointer?.update();
    this.chat.update(dt);
    this.village.update(dt);
    this.lifeView?.update(dt);
    this.toasts.update(dt);
    // An open Notices keeps its list and its "ago" fresh (and closes if you fall meanwhile).
    const np = this.stack.find((p) => p.id === 'notices');
    if (np) {
      if (!noticesAllowed(g)) this.closeNotices();
      else np.tick?.(dt);
    }
    this.coach?.update(dt);
    this.dialog.update(dt);
    this.mind.update(dt);
    this.people.update(dt);
    this.settings.update(dt);

    if (this.invDirty) {
      this.invDirty = false;
      if (this.inventory.isOpen()) this.inventory.render();
      if (this.chest.isOpen()) this.chest.render();
    }

    if (this.pendingSpeech.length && (g.time || 0) - this.pendingSpeech[0].at > 0.6) {
      const sp = this.pendingSpeech.shift();
      // Right after the player spoke, her words are a reply: the brain shows those.
      const replying = Date.now() - (this.chat.lastSentAt || 0) < 9000 || !!safe(() => g.brain?.status?.()?.busy, false);
      if (!replying && !(g.god?.active && !g.god.living)) this.chat.addMessage({ from: 'lyra', text: sp.text, kind: 'initiative' });
    }

    this.thinkPoll -= dt;
    if (this.thinkPoll <= 0) {
      this.thinkPoll = 0.2;
      const busy = !!safe(() => g.brain?.status?.()?.busy, false);
      const want = this.explicitThinking || busy;
      if (want !== this.chat.thinking) Chat.prototype.setThinking.call(this.chat, want);
    }

    // Interact prompt, a few times a second.
    this.promptTimer -= dt;
    if (this.promptTimer <= 0) {
      this.promptTimer = 0.1;
      let label = '';
      // Fallen or carrying someone (§27): "Call for help", "Lay Lyra in the cot"…
      const own = g.state === 'playing' && !this.stack.length ? safe(() => g.survival?.promptFor?.(g.player)) : null;
      if (own != null) label = own;
      else if (g.state === 'playing' && !this.stack.length && g.player && !g.player.downed) {
        const best = safe(() => g.interactions?.best?.(g.player));
        label = best?.label || '';
      }
      if (label !== this.lastPrompt) this.setInteractPrompt(label);
    }

    const p = g.player;
    this.vignette.update(dt, p ? frac(p.hp, p.maxHp) : 1, g.state === 'playing');
  }

  handleHotkeys() {
    const inp = this.game.input;
    if (!inp || this.hotkeyGrace > 0) return;
    if (inp.uiPressed('menu')) {
      inp.consume('menu');
      if (this.hud.jobsOpen) this.hud.closeJobs();
      else if (this.hud.radialOpen) this.hud.closeRadial();
      else if (this.stack.length) this.closeTop();
      else if (this.chat.isOpen()) this.chat.close();
      else this.openPause();
      return;
    }
    // A god game (DESIGN §43): the stranger's panels (people, pack, talk, asking) are not
    // the god's; Esc still opens the menu and closes whatever is open. In a body (step 6) they are.
    if (godEye(this.game)) return;
    const top = this.top();
    // A panel that can be walked with a gamepad (the menu) gets the pad's presses.
    if (top?.padNav && inp.lastDevice === 'gamepad') top.padNav(inp);
    if (inp.uiPressed('mind')) {
      inp.consume('mind');
      if (!top || top === this.mind.panel || top === this.people?.panel || top === this.inventory.panel) this.togglePeople();
      return;
    }
    if (inp.uiPressed('inventory')) {
      inp.consume('inventory');
      if (!top || top === this.inventory.panel || top === this.mind.panel || top === this.people?.panel) this.toggleInventory();
      return;
    }
    if (top) return;
    if (inp.uiPressed('talk')) {
      inp.consume('talk');
      this.talkToNearest();
      return;
    }
    // Alt + 1..5 ask whoever walks with you; alone, there is nobody to ask.
    for (let i = 0; i < COMMANDS.length; i++) {
      if (inp.uiPressed(`cmd${i + 1}`)) {
        inp.consume(`cmd${i + 1}`);
        if (holderOf(this.game)) this.runCommand(COMMANDS[i].id);
      }
    }
  }
}
