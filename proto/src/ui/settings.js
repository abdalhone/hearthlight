// The Settings screen (proto/DESIGN.md §18): one panel people can find. Opened by the "Settings"
// button on the title card and on the pause card (Esc), by the O key, and at its Claude section by
// the chat's "Claude…" button and offline mark (people/ui.js). Four sections:
//   Sound     master, music, effects, ambience and voices; mute (M mutes anywhere, with a toast)
//   Camera    mouse sensitivity and invert-Y (the camera rig's own: game.rig.settings())
//   Claude    who answers, the player's own API key (the chat's own section: renderClaudeSettings)
//   Controls  the key map (never a word of the Ledger before it has woken)
// It pauses the game while open, closes with × / Esc / O, and keeps the sound mix in
// localStorage under thornwood:sound (the key is the chat's: thornwood:chat-settings).
//
//   const settings = createSettings(game, engine);
//   settings.open('sound' | 'camera' | 'claude' | 'controls', { onStatus }) -> the panel handle
//   settings.toggle() / settings.close() / settings.isOpen() / settings.section
//   settings.decorate(cardId)   puts a Settings button on an open card (title, pause)
//   settings.mute()             M: flips the mute and says so in a toast

import { escapeHtml } from './hud.js';
import { renderClaudeSettings } from '../people/ui.js';
import { SENS_MIN, SENS_MAX } from '../render/camera.js';

const SENS_RANGE = [SENS_MIN, SENS_MAX];

export const SECTIONS = Object.freeze([
  ['sound', 'Sound'],
  ['camera', 'Camera'],
  ['claude', 'Claude'],
  ['controls', 'Controls'],
]);

export const SLIDERS = Object.freeze([
  ['master', 'Master'],
  ['music', 'Music'],
  ['effects', 'Effects'],
  ['ambience', 'Ambience'],
  ['voices', 'Voices'],
]);

// The key map (pure, for tests). The Ledger's key shows only once it has woken.
export function keyMap({ ledgerAwake = false } = {}) {
  const rows = [
    ['W A S D', 'walk; keep going to run'],
    ['Mouse', 'look around (click the game to take the mouse; Esc gives it back)'],
    ['Q or middle click', 'lock the view on a foe; again to let go'],
    ['Tab', 'the next foe, while locked on'],
    ['Mouse wheel', 'zoom'],
    ['Left click', 'light swing (three in rhythm)'],
    ['Right click', 'heavy swing (slow, breaks a guard)'],
    ['Space', 'roll (costs stamina)'],
    ['Shift (hold)', 'guard; a press just before a hit parries'],
    ['E', 'talk, pick up, read; spare a beaten foe'],
    ['Enter', 'chat with whoever is near'],
    ['I / C', 'gear / character'],
    ['1 2 3, R', 'pick a card on a level-up, reroll once'],
  ];
  if (ledgerAwake) rows.push(['L', 'the Ledger']);
  rows.push(['O', 'settings'], ['M', 'sound on or off'], ['Esc', 'close a panel, or pause']);
  return rows;
}

export function createSettings(game, engine) {
  let handle = null;
  let section = 'sound';
  let opts = {};
  const hud = () => game.hud;

  function sectionHtml() {
    return `<nav class="tw-set-tabs" role="tablist">${SECTIONS.map(([id, label]) => `<button type="button" role="tab" class="tw-set-tab" data-sec="${id}" aria-selected="${id === section}">${label}</button>`).join('')}</nav>
      <div class="tw-set-body" data-sec-body="${section}"></div>
      <p class="tw-set-foot"><span class="tw-key">O</span> or <span class="tw-key">Esc</span> closes &nbsp;·&nbsp; <span class="tw-key">M</span> sound on or off, anywhere</p>`;
  }

  function renderSound(el) {
    const mix = engine.mix;
    el.innerHTML = `${SLIDERS.map(
      ([k, label]) => `<label class="tw-set-slider" data-mix="${k}">
          <span class="tw-set-name">${label}</span>
          <input type="range" min="0" max="100" step="1" value="${Math.round(mix[k] * 100)}" aria-label="${label} volume">
          <span class="tw-set-val">${Math.round(mix[k] * 100)}</span>
        </label>`,
    ).join('')}
      <div class="tw-set-row">
        <button type="button" class="tw-btn tw-set-mute" aria-pressed="${mix.muted}">${mix.muted ? 'Sound is off: turn it on' : 'Mute all sound'}</button>
        <span class="tw-muted">${engine.unlocked ? '' : 'Sound starts with your first click.'}</span>
      </div>
      <p class="tw-muted">All of it is made by the game as it plays: the music, the forest, every swing.</p>`;
    for (const row of el.querySelectorAll('[data-mix]')) {
      const k = row.dataset.mix;
      const input = row.querySelector('input');
      const val = row.querySelector('.tw-set-val');
      input.addEventListener('input', () => {
        engine.setMix({ [k]: input.value / 100 });
        val.textContent = input.value;
      });
      // a little sound to hear the new level by (music and ambience are heard as they play)
      input.addEventListener('change', () => {
        if (k === 'voices') engine.play('murmur', { who: 'peddler', syllables: 3 });
        else if (k === 'master' || k === 'effects') engine.play('ui-tick');
      });
    }
    el.querySelector('.tw-set-mute').addEventListener('click', () => {
      mute({ toast: false });
      renderSound(el);
    });
  }

  // The camera rig's own settings (render/camera.js: kept under thornwood.camera by the rig).
  function renderCamera(el) {
    const rig = game.rig;
    if (!rig?.settings) {
      el.innerHTML = '<p class="tw-muted">The camera is not here yet.</p>';
      return;
    }
    const c = rig.settings();
    const pct = Math.round(c.sensitivity * 100);
    el.innerHTML = `<label class="tw-set-slider" data-cam="sensitivity">
        <span class="tw-set-name">Mouse speed</span>
        <input type="range" min="${Math.round(SENS_RANGE[0] * 100)}" max="${Math.round(SENS_RANGE[1] * 100)}" step="5" value="${pct}" aria-label="Mouse sensitivity">
        <span class="tw-set-val">${pct}</span>
      </label>
      <label class="tw-set-check" data-cam="invertY">
        <input type="checkbox" ${c.invertY ? 'checked' : ''}>
        <span>Invert up and down (push the mouse forward to look down)</span>
      </label>
      <p class="tw-muted">${game.input?.look?.wanted === false ? 'The mouse is free in this mode (?mouselock=0): it aims, the view follows.' : 'Click the game to take the mouse for looking around; Esc gives it back. The wheel zooms.'}</p>`;
    const input = el.querySelector('[data-cam="sensitivity"] input');
    const val = el.querySelector('[data-cam="sensitivity"] .tw-set-val');
    input.addEventListener('input', () => {
      const v = rig.setSensitivity(input.value / 100);
      val.textContent = String(Math.round(v * 100));
    });
    const box = el.querySelector('[data-cam="invertY"] input');
    box.addEventListener('change', () => {
      box.checked = rig.setInvertY(box.checked);
      engine.play('ui-tick');
    });
  }

  function renderClaude(el) {
    const chat = game.people?.chatApi?.();
    if (!chat) {
      el.innerHTML = '<p class="tw-muted">The people are not here yet.</p>';
      return;
    }
    el.innerHTML = '<div class="tw-set-claude"></div>';
    renderClaudeSettings(el.firstElementChild, chat, { onStatus: (s) => opts.onStatus?.(s) });
  }

  function renderControls(el) {
    const awake = (game.ledger?.stage || 0) >= 1;
    el.innerHTML = `<table class="tw-set-keys"><tbody>${keyMap({ ledgerAwake: awake })
      .map(([k, what]) => `<tr><th><span class="tw-key">${escapeHtml(k)}</span></th><td>${escapeHtml(what)}</td></tr>`)
      .join('')}</tbody></table>`;
  }

  function show(sec) {
    section = SECTIONS.some(([id]) => id === sec) ? sec : 'sound';
    if (!handle?.body) return;
    const body = handle.body.querySelector('.tw-set-body');
    body.dataset.secBody = section;
    for (const b of handle.body.querySelectorAll('.tw-set-tab')) b.setAttribute('aria-selected', String(b.dataset.sec === section));
    if (section === 'sound') renderSound(body);
    else if (section === 'camera') renderCamera(body);
    else if (section === 'claude') renderClaude(body);
    else renderControls(body);
  }

  function mute({ toast = true } = {}) {
    const muted = engine.toggleMute();
    if (toast) hud().toast(muted ? 'Sound off (M)' : 'Sound on (M)', { tone: 'info', ms: 1400 });
    if (handle && section === 'sound') show('sound');
    return muted;
  }

  const settings = {
    get section() {
      return section;
    },
    isOpen: () => !!handle && !handle.closed && hud().isOpen('settings'),
    open(sec = 'sound', o = {}) {
      opts = o || {};
      if (settings.isOpen()) {
        show(sec);
        return handle;
      }
      section = sec;
      handle = hud().panel({
        id: 'settings',
        title: 'Settings',
        className: 'tw-settings',
        pauses: true,
        onClose: () => {
          handle = null;
          opts = {};
        },
        render(body) {
          if (!body || body.nodeType !== 1) return;
          body.innerHTML = sectionHtml();
          for (const b of body.querySelectorAll('.tw-set-tab')) b.addEventListener('click', () => show(b.dataset.sec));
        },
      });
      if (handle?.closed) {
        handle = null;
        return null;
      }
      show(sec);
      return handle;
    },
    close() {
      return hud().closePanel('settings', 'button');
    },
    toggle(sec) {
      if (settings.isOpen()) return void settings.close();
      settings.open(sec || 'sound');
    },
    mute,
    // A "Settings" button on a card that is open (the title card, the pause card).
    decorate(cardId) {
      const root = hud().root;
      const row = root?.querySelector?.(`.tw-panel[data-panel="${cardId}"] .tw-card-buttons`);
      if (!row || row.querySelector('.tw-set-open')) return false;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tw-btn tw-set-open';
      b.textContent = 'Settings';
      b.title = 'Sound, camera, Claude and the keys (O)';
      b.addEventListener('click', () => settings.open('sound'));
      row.appendChild(b);
      return true;
    },
  };
  return settings;
}
