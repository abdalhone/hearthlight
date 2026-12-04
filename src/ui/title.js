// Title screen (DESIGN.md §14, §24): name, an animated scene behind (the renderer's title
// view, plus drifting embers here), and one short menu: Continue (when a save exists),
// New game, Prologue, The Book of Halcyre, Past lives (when a story has ended), Settings,
// How to play; a line naming the mind the people of Hearthvale use.

import { h, button, setText, icon, clear } from './dom.js';
import { makePanel } from './modal.js';
import { HOW_TO_PLAY, TITLE_TAGLINES, CONTROL_DEVICES, controlsFor } from './content.js';
import { SAVE_KEY, DAY_SECONDS } from '../core/constants.js';
import { openCodex } from './codex.js';
import { openPastLives } from './memorial.js';
import { canOfferMove, moveRequest, acceptMove, OLD_ORIGIN } from '../core/old_address.js';
import { loadApiKey } from '../core/settings.js';
import { readPastLives } from '../survival/past_lives.js';
import { menuIcon } from './overlays.js';

// A menu button with its place's icon (the same icon as in the in-game menu).
function menuButton(id, label, cls, onClick) {
  const b = button(label, { cls: `${cls} title-${id}`, onClick });
  b.prepend(menuIcon(id));
  return b;
}

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

// Set once the old address has answered that it keeps no API key (DESIGN §41.7).
const NO_OLD_KEY = 'hearthlight.oldaddress.nokey';

// The key the move brought (DESIGN §41.7) takes effect at once, as a key saved in Settings does.
export function keyArrived(game) {
  const key = safe(() => loadApiKey(), '') || '';
  if (!key || !game) return false;
  game.apiKey = key;
  safe(() => game.bus?.emit('settings_changed', { key: 'apiKey', value: true }));
  safe(() => game.brain?.init?.());
  return true;
}

export class TitleScreen {
  constructor(ui) {
    this.ui = ui;
    this.game = ui.game;
    this.el = null;
    this.busy = false;
    this.hasSave = false;
  }

  build() {
    const embers = h('div', { class: 'embers', 'aria-hidden': 'true' });
    // Deterministic spread: decoration should look the same on every visit.
    for (let i = 0; i < 22; i++) {
      const x = (i * 37 + 11) % 100;
      const d = 7 + ((i * 13) % 9);
      const delay = -((i * 1.7) % d);
      const s = 2 + (i % 3);
      const e = h('i', { class: i % 5 === 0 ? 'ember arcane' : 'ember' });
      e.style.cssText = `--x:${x}%;--d:${d}s;--delay:${delay}s;--s:${s}px;--drift:${(i % 2 ? 1 : -1) * (8 + (i % 4) * 6)}px`;
      embers.append(e);
    }
    this.continueBtn = menuButton('continue', 'Continue', 'btn-ember btn-big', () => this.onContinue());
    this.continueBtn.hidden = true;
    this.continueInfo = h('span', { class: 'continue-info' });
    this.continueBtn.append(this.continueInfo);
    this.newBtn = menuButton('newGame', 'New game', 'btn-big', () => this.onNew());
    // The story: watch the prologue again, or read what is known of the world.
    const prologueBtn = menuButton('prologue', 'Prologue', 'btn-ghost', () => this.onPrologue());
    const bookBtn = menuButton('book', 'The Book of Halcyre', 'btn-ghost', () => openCodex(this.ui));
    // Stories that ended in death with no kept flame (DESIGN §27).
    this.pastBtn = menuButton('pastLives', 'Past lives', 'btn-ghost', () => openPastLives(this.ui));
    this.pastBtn.hidden = true;
    const settingsBtn = menuButton('settings', 'Settings', 'btn-ghost', () => this.ui.openSettings());
    const howBtn = menuButton('howTo', 'How to play', 'btn-ghost', () => this.openHowTo());
    // A game played at the old address (round 16 verify, src/core/old_address.js): brought over
    // on the player's word, shown only on the game's own address with no save of its own.
    this.moveBtn = button('Bring your game from localhost:5173', { cls: 'btn-ghost title-moveGame', title: 'A game played before at http://localhost:5173 is kept there by the browser: bring it here', onClick: () => this.onMove() });
    this.moveBtn.prepend(menuIcon('home'));
    this.moveBtn.hidden = true;
    this.mindLine = h('p', { class: 'mind-line' });
    const tagline = TITLE_TAGLINES[0];
    this.el = h(
      'div',
      { class: 'title-screen', hidden: true },
      embers,
      h('div', { class: 'title-vignette', 'aria-hidden': 'true' }),
      h(
        'main',
        { class: 'title-card' },
        h('div', { class: 'logo' }, h('span', { class: 'logo-flame', 'aria-hidden': 'true' }, icon('flame')), h('h1', { class: 'logo-text', text: 'Hearthlight' })),
        h('p', { class: 'tagline', text: tagline }),
        h('nav', { class: 'title-menu', 'aria-label': 'Main menu' }, h('div', { class: 'title-main' }, this.continueBtn, this.newBtn), h('div', { class: 'title-row title-story' }, prologueBtn, bookBtn, this.pastBtn), h('div', { class: 'title-row title-sys' }, settingsBtn, howBtn), this.moveBtn),
        this.mindLine,
      ),
      h('footer', { class: 'title-foot', text: 'All art and sound are made in your browser as you play.' }),
    );
    return this.el;
  }

  show() {
    if (!this.el) return;
    this.el.hidden = false;
    this.busy = false;
    this.newBtn.disabled = false;
    this.continueBtn.disabled = false;
    this.refreshMindLine();
    this.checkSave();
    this.pastBtn.hidden = !safe(() => readPastLives().length, 0);
    this.game.runtime?.onChange?.((name) => {
      if (name === '*' || name === 'sample' || name === 'db' || name === 'user') {
        this.refreshMindLine();
        if (name === '*' && !this.el.hidden) this.checkSave();
      }
    });
  }

  hide() {
    if (this.el) this.el.hidden = true;
  }

  isVisible() {
    return !!this.el && !this.el.hidden;
  }

  refreshMindLine() {
    if (!this.mindLine) return;
    const st = safe(() => this.game.brain?.status?.()) || {};
    // Minds (round 14b): Lyra is one person among many; the line names what thinks for them.
    let text;
    if (st.provider === 'claude.ai') text = 'Minds: Claude, through claude.ai';
    else if (st.provider === 'api') text = 'Minds: Claude, with your API key';
    else text = `Minds: ${String(st.label || 'offline').replace(/^lyra'?s?\s+/i, '').replace(/\bher\b/gi, 'their') || 'offline'}`;
    setText(this.mindLine, text);
    this.mindLine.dataset.provider = st.provider || 'local';
  }

  async checkSave() {
    let has = false;
    try {
      has = await this.game.save?.hasSave?.();
    } catch {
      has = false;
    }
    this.hasSave = !!has;
    if (!this.el || this.el.hidden) return;
    this.continueBtn.hidden = !this.hasSave;
    // A game, or (with a game here already) the API key, can come from the old address (§41.7).
    // A key the old address said it does not keep is not offered again on every visit.
    const noOldKey = this.hasSave && !!safe(() => localStorage.getItem(NO_OLD_KEY), null);
    this.moveBtn.hidden = noOldKey || !safe(() => canOfferMove(window.location, localStorage, this.game.runtime), false);
    // Only its label changes: the button keeps its icon.
    setText(this.moveBtn.querySelector('.btn-label') || this.moveBtn, this.hasSave ? 'Bring your API key from localhost:5173' : 'Bring your game from localhost:5173');
    this.moveBtn.setAttribute('title', this.hasSave ? 'An API key used before at http://localhost:5173 is kept there by the browser: bring it here' : 'A game played before at http://localhost:5173 is kept there by the browser: bring it here');
    if (this.hasSave) {
      const local = safe(() => JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'));
      const day = local?.clock?.t != null ? Math.floor(local.clock.t / DAY_SECONDS) + 1 : null;
      setText(this.continueInfo, day ? `Day ${day}` : '');
    }
  }

  // Open the old address's move page; it posts what it keeps back to this window only.
  onMove() {
    if (this.moving) return;
    const done = (text, tone = 'info') => {
      this.moving = false;
      window.removeEventListener('message', onMsg);
      clearTimeout(timer);
      this.ui.toast(text, tone);
      this.checkSave();
    };
    const onMsg = (e) => {
      if (e.origin !== OLD_ORIGIN) return;
      const r = acceptMove(e, localStorage);
      if (!r.keyMoved && !e.data?.hadKey) safe(() => localStorage.setItem(NO_OLD_KEY, '1'));
      if (r.keyMoved) {
        keyArrived(this.game);
        this.refreshMindLine();
      }
      if (r.ok && r.moved && r.keyMoved) done('Your game and your API key are here now. Continue where you left it.', 'good');
      else if (r.ok && r.moved) done('Your game is here now. Continue where you left it.', 'good');
      else if (r.ok) done('Your API key is here now: Claude answers again.', 'good');
      else if (r.why === 'no_save') done('No Hearthlight game or key is kept at localhost:5173.', 'warn');
      // A game here and no key came: say which (the old address may keep no key at all).
      else if (r.why === 'has_save') done(safe(() => loadApiKey(), '') ? 'A game is already saved here, and so is a key; nothing was moved.' : 'No API key is kept at localhost:5173. Your game here stays as it is.', 'warn');
      else done('That did not look like a Hearthlight game; nothing was moved.', 'warn');
    };
    window.addEventListener('message', onMsg);
    const win = moveRequest(window);
    this.moving = true;
    const timer = setTimeout(() => done(win ? 'Nothing came from localhost:5173. Start the game with play.bat and try again.' : 'The browser blocked the small window. Allow pop-ups for this page and try again.', 'warn'), 12000);
  }

  async onContinue() {
    if (this.busy) return;
    this.busy = true;
    this.game.audio?.unlock();
    this.game.audio?.play('ui_open');
    this.continueBtn.disabled = true;
    this.newBtn.disabled = true;
    setText(this.continueInfo, 'Loading…');
    try {
      await this.game.continueGame();
    } catch (err) {
      console.warn('[title] continue failed', err);
      this.busy = false;
      this.continueBtn.disabled = false;
      this.newBtn.disabled = false;
      this.ui.toast('That save could not be loaded.', 'warn');
    }
  }

  onNew() {
    if (this.busy) return;
    this.game.audio?.unlock();
    const start = () => {
      this.busy = true;
      this.newBtn.disabled = true;
      this.continueBtn.disabled = true;
      this.game.audio?.play('ui_open');
      try {
        this.game.newGame({ prologue: true });
      } catch (err) {
        console.error('[title] new game failed', err);
        this.busy = false;
        this.newBtn.disabled = false;
      }
    };
    // Death is dangerous (§27): say so before the journey starts, every time.
    const soft = this.game.settings?.deathMode === 'home';
    const death = soft
      ? 'If you fall, someone may carry you to Mira in time. If not, you wake at home, and every coin you carried stays where you fell until you walk back for it (you chose this in Settings).'
      : 'If you fall, you lie bleeding: call for help, and Lyra or the village may carry you to Mira in time. If nobody does, you die — and unless Sister Aveline keeps a flame for you at the chapel, your story ends for good: this save closes and moves to Past lives. If the flame brings you back, every coin you carried stays where you fell. You can soften this in Settings.';
    const text = this.hasSave ? `${death} Your saved game will be replaced the next time this new one saves; Lyra will not remember the old one.` : death;
    this.ui.confirm({ title: this.hasSave ? 'Start a new journey?' : 'Death is dangerous here', text, yes: this.hasSave ? 'Start fresh' : 'Begin', no: 'Go back', danger: this.hasSave }).then((yes) => yes && start());
  }

  onPrologue() {
    if (this.busy || this.game.story?.isPlaying?.()) return;
    this.game.audio?.unlock();
    this.game.story?.playPrologue({ world: false });
  }

  // How to play: the controls for the device in hand (switchable), then what the game
  // is about. `section` scrolls to one part ('controls' from Settings → Controls).
  openHowTo(section = '') {
    const prev = this.ui.stack.find((p) => p.id === 'howto');
    if (prev) this.ui.closeModal(prev, true);
    const panel = makePanel({ id: 'howto', title: 'How to play', subtitle: 'Hearthvale, its people, and you', iconName: 'hand', cls: 'panel-wide' });
    let target = null;
    // The magic lessons, again: they point at the real buttons as they become relevant.
    const coach = this.ui.coach;
    let lessons = null;
    if (coach) {
      const replay = h('button', { type: 'button', class: 'btn btn-ember how-replay', text: 'Replay the magic lessons' });
      replay.addEventListener('click', () => {
        coach.replay();
        setText(replay, this.game.state === 'playing' ? 'They start when you are back in the world' : 'They start in your next game');
        replay.disabled = true;
      });
      lessons = h('section', { class: 'box how how-lessons' }, h('h3', { text: 'Magic, step by step' }), h('p', { text: 'Short lessons that point at the real buttons: casting, aiming, mana, your weave buttons, and making weaves in the Spellbook.' }), replay);
    }
    for (const sec of HOW_TO_PLAY) {
      const box = h('section', { class: `box how how-${sec.id}`, 'data-section': sec.id }, h('h3', { text: sec.title }));
      if (sec.controls) box.append(...this.controlsBlock());
      if (sec.text) box.append(h('p', { text: sec.text }));
      if (sec.rows) {
        const dl = h('dl', { class: 'how-rows' });
        for (const [k, v] of sec.rows) dl.append(h('div', { class: 'how-row' }, h('dt', { text: k }), h('dd', { text: v })));
        box.append(dl);
      }
      if (sec.id === section) target = box;
      panel.body.append(box);
      if (lessons && sec.id === 'controls') panel.body.append(lessons);
    }
    this.ui.openModal(panel);
    if (target && target !== panel.body.firstElementChild) requestAnimationFrame(() => (panel.body.scrollTop = target.offsetTop - panel.body.offsetTop));
    return panel;
  }

  // Touch, Keyboard & mouse or Gamepad: one list at a time, the one in your hands first.
  controlsBlock() {
    const inp = this.game.input;
    let device = this.ui.isTouch ? 'touch' : inp?.lastDevice === 'gamepad' ? 'pad' : 'keys';
    const dl = h('dl', { class: 'how-rows how-controls' });
    const seg = h('div', { class: 'segmented how-devices', role: 'radiogroup', 'aria-label': 'Controls for' });
    const fill = () => {
      clear(dl);
      for (const [what, how] of controlsFor(device)) dl.append(h('div', { class: 'how-row' }, h('dt', { text: what }), h('dd', { text: how })));
      for (const b of seg.children) b.setAttribute('aria-checked', b.dataset.device === device ? 'true' : 'false');
    };
    for (const d of CONTROL_DEVICES) {
      const b = h('button', { type: 'button', class: 'seg', role: 'radio', 'data-device': d.id, 'aria-checked': 'false', text: d.label });
      b.addEventListener('click', () => {
        device = d.id;
        fill();
      });
      seg.append(b);
    }
    fill();
    return [seg, dl];
  }
}
