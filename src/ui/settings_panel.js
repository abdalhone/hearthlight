// Settings (DESIGN.md §14, §24): five tabs (Game, Controls, Sound & voices, Minds
// (Claude), Display), every option exactly once, each with a short plain label and a
// one-line note. A group may also hold action rows (a button, not a setting): Game →
// Practice has "Reset stat points", "Free stat points" and "Try all magic" (each asks
// first, ui.confirm). Every field goes through game.setSetting so other modules hear
// `settings_changed`. The API key is stored only in this browser. Save and Quit live in
// the menu, the list of keys and buttons in How to play (Controls links there).

import { godEye } from '../god/focus.js';
import { h, button, clear, setText, icon } from './dom.js';
import { makePanel } from './modal.js';
import { saveApiKey, loadApiKey, saveGoogleKey, loadGoogleKey, DEFAULT_SETTINGS, AUTO_MODEL } from '../core/settings.js';
import { onGameAddress, moveRequest, acceptMove, OLD_ORIGIN } from '../core/old_address.js';
import { offlineWords, pickGemma, pickLite, triesFrom } from '../ai/brain/providers.js';

export const SETTINGS_TABS = [
  { id: 'game', label: 'Game', icon: 'flag' },
  { id: 'controls', label: 'Controls', icon: 'hand' },
  { id: 'sound', label: 'Sound & voices', icon: 'mic' },
  { id: 'minds', label: 'Minds (Gemma, Claude)', icon: 'mind' },
  { id: 'display', label: 'Display', icon: 'sun' },
];

// Settings kept for saves but no longer shown (round 18, the author): the stranger's name and
// Lyra's name. The god names itself instead (godName).
export const UNSHOWN_SETTING_KEYS = Object.freeze(['playerName', 'companionName']);

// Where every setting lives: tab → groups → keys. Each key appears exactly once.
export const SETTINGS_LAYOUT = {
  game: [
    // Round 18 (the author): the god's own name; Lyra's is hers, not ours to change.
    { id: 'names', title: 'Your name', keys: ['godName'] },
    { id: 'journey', title: 'Your journey', keys: ['deathMode', 'finishers', 'cloudSave'] },
    { id: 'years', title: 'The years', keys: ['yearDays', 'oldAge'] },
    { id: 'practice', title: 'Practice', keys: [], actions: ['resetPoints', 'freePoints', 'trialMagic'] },
  ],
  controls: [
    { id: 'touch', title: 'Touch', keys: ['touchScale', 'leftHanded', 'touchBuzz'] },
    { id: 'mouse', title: 'Mouse', keys: ['aimGuideIdle'], howTo: true },
  ],
  sound: [
    { id: 'volume', title: 'Volume', keys: ['musicVol', 'sfxVol'] },
    { id: 'voices', title: 'Voices in the cutscenes', note: 'The story scenes are spoken. Everywhere else, words are text.', keys: ['voices', 'voiceVol'] },
  ],
  minds: [
    { id: 'lyra', title: 'Minds', keys: ['brain', 'modelTier'], actions: ['backupMind'] },
    { id: 'apikey', title: 'Your own keys (Gemma, Claude)', keys: ['apiModel', 'gemmaFast', 'gemmaDeep', 'gemmaLast'] }, // the Gemma boxes are drawn in the Google block
    { id: 'village', title: 'Villagers', keys: ['villageAi'] },
  ],
  display: [
    { id: 'screen', title: 'Screen', keys: ['zoom', 'uiSize', 'showQuestLine', 'reduceMotion', 'showFps'] },
    { id: 'words', title: 'Words', keys: ['textSpeed', 'showThoughts'] },
  ],
};

// A god's Settings (round 18, the author: "fix the stuff in settings that doesn't make sense
// now"): nothing of the stranger's body (dying, finishers, stat points, weaves and their aim,
// the phone's touch controls, the mission line, the camera zoom the wheel now sets) and no
// story-scene voices (the god game has no cutscenes yet). The stranger's game (an old save, in
// play) keeps the full layout.
export const GOD_LAYOUT = {
  game: [
    { id: 'names', title: 'Your name', keys: ['godName'] },
    { id: 'saving', title: 'Saving', keys: ['cloudSave'] },
    { id: 'years', title: 'The years', keys: ['yearDays', 'oldAge'] },
  ],
  controls: [
    { id: 'god', title: 'Keys and mouse', note: 'W A S D, a screen edge or a drag looks around; the wheel zooms; a click opens a card; G gives a power; X makes a sign (then click where it falls); M makes a miracle of your own; Send against… on a follower\'s card sends them after a great one (with its level and their odds in words); Call to the stones on the card of anyone who carries your power orders them up to the stones; F follows; Space pauses; 1 2 3 set the pace; Home goes to the shrine; H shows Notices; V shows Hearthvale today; Esc closes.', keys: [], howTo: true },
  ],
  sound: [{ id: 'volume', title: 'Volume', keys: ['musicVol', 'sfxVol'] }],
  minds: SETTINGS_LAYOUT.minds,
  display: [
    { id: 'screen', title: 'Screen', keys: ['uiSize', 'reduceMotion', 'showFps'] },
    { id: 'words', title: 'Words', keys: ['textSpeed', 'showThoughts'] },
  ],
};

// Which layout: the stranger's only while a stranger's game is in play; from the title a new
// game is a god's, so a god's Settings.
export function layoutFor(game) {
  const stranger = !!game?.map && !godEye(game);
  return stranger ? SETTINGS_LAYOUT : GOD_LAYOUT;
}

// Action rows (a group's `actions`): a label, a one-line note and a button; not settings,
// so not saved with them (each one acts on the journey in play).
export const ACTION_ROWS = {
  resetPoints: { label: 'Reset stat points', note: 'Every point you spent comes back to spend again, free. Level, gear and weaves stay.', button: 'Reset' },
  freePoints: { label: 'Free stat points', note: 'Raise every stat as far as you like, free. Off: back to the points you really spent.', button: 'Turn on' },
  backupMind: { label: 'Back up', note: "Save Lyra's whole mind (her memories, diary and how she sees you) as a file. Nothing in it can be edited here.", button: 'Back up' },
  trialMagic: { label: 'Try all magic', note: 'Every shape, essence, twist and price, to try. Off: back to what you earned (rewards earned meanwhile stay).', button: 'Turn on' },
};

// Settings the touch and aim controls keep outside DEFAULT_SETTINGS (unset = default).
export const EXTRA_SETTING_KEYS = ['touchScale', 'leftHanded', 'touchBuzz', 'aimGuideIdle', 'showQuestLine', 'uiSize']; // (aimGuides: the old row, read only when a saved setting has it off)

// Every key the panel shows, in order, with its tab: [{ key, tab, group }].
export function settingKeysInLayout() {
  const out = [];
  for (const t of SETTINGS_TABS) for (const g of SETTINGS_LAYOUT[t.id] || []) for (const key of g.keys) out.push({ key, tab: t.id, group: g.id });
  return out;
}

const BRAIN_CHOICES = [
  ['auto', 'Automatic', 'Gemma with your Google AI Studio key when one is saved (from your own computer), then Claude on claude.ai or your Claude key, else the offline mind.'],
  ['gemma', 'Gemma via Google AI Studio', 'Your own Google AI Studio key, from your own computer (update.bat). If Gemma does not answer, Claude, then the offline mind.'],
  ['claude', 'Claude via claude.ai', 'Only when the game runs on claude.ai; otherwise her offline mind.'],
  ['apikey', 'Claude via your API key', 'For copies of the game you host yourself.'],
  ['local', 'Offline mind', 'Her built-in mind. No network, instant replies.'],
];

// The plain rows: kind, label, one-line note, options. `on`: a toggle that is on until
// turned off (unset = on). The radio lists (brain, villageAi) and the API model are built
// by their own methods.
export const SETTING_ROWS = {
  // Fix round 4, item 5: drawn inside the Google AI Studio block (googleBlock), described here.
  gemmaFast: { kind: 'text', label: 'Fast model (everyday talk)', note: 'Gemma for everyday talk, greetings and quick choices. Empty: found from your key.' },
  gemmaDeep: { kind: 'text', label: 'Deep model (big moments)', note: 'Gemma for the stones, dreams, betrayal, juries and big decisions. Empty: found from your key.' },
  gemmaLast: { kind: 'text', label: 'Last try (weakest model)', note: 'The last of the five tries, e.g. a Flash-Lite. Empty: found from your key.' },
  playerName: { kind: 'text', label: 'Your name', note: 'What the people of Hearthvale call you.', max: 20 },
  godName: { kind: 'text', label: "The god's name", note: 'The name you wake with under the shrine. Nobody in Hearthvale knows it yet.', max: 24 },
  companionName: { kind: 'text', label: "Lyra's name", note: 'The name Lyra answers to, if you would rather call her something else.', max: 20 },
  deathMode: {
    kind: 'select',
    label: 'When you die',
    note: 'Ends: with no rescue and no kept flame, this save closes for good. Home: you wake in bed; your coins wait where you fell.',
    options: [
      ['final', 'Your story ends'],
      ['home', 'Wake at home'],
    ],
  },
  finishers: {
    kind: 'select',
    label: 'Finishers',
    note: 'The short scene when a killing blow falls. Brief or off: the same blow, less to see.',
    options: [
      ['full', 'Full'],
      ['brief', 'Brief'],
      ['off', 'Off'],
    ],
  },
  cloudSave: { kind: 'toggle', label: 'Copy in my claude.ai account', note: 'Your journey follows you to your other devices.' },
  yearDays: {
    kind: 'select',
    label: 'A year lasts',
    note: 'People turn a year older on their birthdays. Ages stay as they are when you change it.',
    options: [
      [12, '12 days'],
      [24, '24 days'],
      [48, '48 days'],
      [96, '96 days'],
    ],
    fallback: 12,
  },
  oldAge: { kind: 'toggle', label: 'People die of old age', note: 'The very old may die in their sleep, in time. Never in your first year, never a child.' },
  touchScale: {
    kind: 'select',
    label: 'Button size',
    note: 'The buttons on a phone or tablet.',
    options: [
      [0.9, 'Smaller'],
      [1, 'Normal'],
      [1.15, 'Larger'],
    ],
    fallback: 1,
  },
  leftHanded: { kind: 'toggle', label: 'Left-handed', note: 'Move with your right thumb, fight with your left.' },
  touchBuzz: { kind: 'toggle', on: true, label: 'Buzz', note: 'A small vibration when you press a button, where the phone allows it.' },
  aimGuides: { kind: 'toggle', on: true, label: 'Aim guide', note: 'Shows where a weave will go, under the mouse.' },
  // Round 15 (DESIGN §40.6; the author: "the highlight of where it would go ... stays on"): the
  // aim shows only while a weave is pressed or held. This opt-in brings back a faint guide of
  // the marked weave under the mouse in a fight between casts (the old row, aimGuides, only
  // turned that guide off, and is still honoured when a save of the settings has it off).
  aimGuideIdle: { kind: 'toggle', label: 'Aim guide between casts', note: 'Off: the aim shows only while you press or hold a weave. On: a faint guide of the marked weave under the mouse in a fight.' },
  musicVol: { kind: 'range', label: 'Music' },
  sfxVol: { kind: 'range', label: 'Effects' },
  voices: { kind: 'toggle', label: 'Spoken scenes', note: 'The narrator, Lyra and the others speak their lines.' },
  voiceVol: { kind: 'range', label: 'Voice volume' },
  modelTier: {
    kind: 'select',
    label: 'On claude.ai',
    note: 'Deeper thought answers more slowly.',
    options: [
      ['quick', 'Quick replies'],
      ['default', 'Deeper thought'],
    ],
  },
  zoom: {
    kind: 'select',
    label: 'Zoom',
    note: 'How close the camera is.',
    options: [
      [0.75, 'Far'],
      [1, 'Normal'],
      [1.25, 'Close'],
      [1.5, 'Closest'],
    ],
  },
  uiSize: {
    kind: 'select',
    label: 'Interface size',
    note: 'The HUD, the weave bar and the panels, with a mouse. Phones keep theirs.',
    options: [
      ['small', 'Small'],
      ['normal', 'Normal'],
      ['large', 'Large'],
    ],
    fallback: 'normal',
  },
  showQuestLine: { kind: 'toggle', on: true, label: 'Mission line', note: 'The mission you follow, in one line at the top. Tap it for all your missions.' },
  reduceMotion: { kind: 'toggle', label: 'Reduce motion', note: 'Less shaking, flashing and drifting.' },
  showFps: { kind: 'toggle', label: 'Frame rate', note: 'Frames per second, in a corner.' },
  textSpeed: {
    kind: 'select',
    label: 'Text speed',
    note: 'How fast words appear in speech bubbles.',
    options: [
      [0.6, 'Slow'],
      [1, 'Normal'],
      [1.6, 'Fast'],
      [3, 'Instant-ish'],
    ],
  },
  showThoughts: { kind: 'toggle', label: 'Thought bubbles', note: 'What she is thinking, above her head.' },
};

// The brain's last error code, as something a player can act on.
const PROBLEMS = {
  auth: 'your API key was not accepted',
  rate_limited: 'too many requests just now; she answers on her own for a while',
  connection: 'Claude could not be reached from here',
  invalid_request: 'Claude did not accept how the game asked; she answered on her own',
  model_denied: 'your key may not use that model; pick another, or leave it on Automatic',
  no_credit: 'your Anthropic account is out of credit or at its spend limit; add credit or raise the limit in the Anthropic Console',
  usage_limit: 'you have reached your Claude usage limit on claude.ai; she answers on her own until it resets',
  bad_reply: 'Claude answered in the wrong form once; she answered on her own',
  timeout: 'Claude took too long to answer; she answered on her own',
  session_expired: 'your claude.ai session expired; sign in again',
  refused: 'Claude declined one message',
  invalid_json: 'one reply came back garbled',
  upstream_error: 'Claude had a problem; she answered on her own',
  not_granted: 'Claude is not allowed in this view',
  sampling_disabled: 'Claude is switched off for this view',
  not_declared: 'Claude is not available in this view',
  not_available: 'Claude is not available in this view',
  capability_disabled: 'Claude is switched off for this view',
  capability_removed: 'Claude is no longer available in this view',
  cancelled: '',
};

export function problemWords(code) {
  if (!code) return '';
  if (Object.prototype.hasOwnProperty.call(PROBLEMS, code)) return PROBLEMS[code];
  return String(code).replace(/_/g, ' ');
}

function safe(fn, fallback = null) {
  try {
    const v = fn();
    return v === undefined ? fallback : v;
  } catch {
    return fallback;
  }
}

let rowSeq = 0;

export class SettingsPanel {
  constructor(ui) {
    this.ui = ui;
    this.game = ui.game;
    this.panel = null;
    this.tab = 'game';
  }

  isOpen() {
    return !!this.panel && this.ui.stack.includes(this.panel);
  }

  open(tab) {
    if (tab && SETTINGS_TABS.some((t) => t.id === tab)) this.tab = tab;
    if (this.isOpen()) {
      this.showTab(this.tab);
      return;
    }
    const panel = makePanel({ id: 'settings', title: 'Settings', subtitle: 'Changes apply right away', iconName: 'gear', cls: 'panel-settings' });
    panel.pauses = this.game.state === 'playing';
    this.panel = panel;
    panel.onClose = () => {
      // A key typed or pasted but never saved is saved as the panel closes (DESIGN §41.7).
      safe(() => this._keyField?.value?.trim() && this._saveKey?.click());
      this._keyField = null;
      this._saveKey = null;
      this.panel = null;
      this.statusEl = null;
    };
    this.ui.openModal(panel);
    this.render();
  }

  close() {
    if (this.isOpen()) this.ui.closeModal(this.panel);
  }

  set(key, value) {
    const g = this.game;
    g.setSetting(key, value);
    switch (key) {
      case 'musicVol':
      case 'sfxVol':
        g.audio?.applyVolumes?.();
        break;
      case 'voiceVol':
        g.voice?.applyVolume?.();
        break;
      case 'voices':
        if (!value) g.voice?.stop?.();
        this.refreshDeps();
        break;
      case 'zoom':
        safe(() => g.renderer?.resize?.());
        break;
      case 'reduceMotion':
        this.ui.applyMotion();
        break;
      case 'playerName':
        if (g.player) g.player.name = value;
        break;
      case 'godName':
        safe(() => g.godView?.refresh?.());
        break;
      case 'companionName':
        if (g.companion) g.companion.name = value;
        break;
      case 'brain':
      case 'modelTier':
      case 'apiModel':
        this.reinitBrain();
        break;
      case 'cloudSave':
        if (value) g.save?.save?.('manual');
        break;
      default:
    }
  }

  reinitBrain() {
    const g = this.game;
    safe(() => g.brain?.init?.());
    // 'Always' needs Claude (claude.ai or a key); it falls back when neither is there.
    const pid = safe(() => g.brain?.providers?.currentId?.(), null);
    if (g.settings?.villageAi === 'always' && pid !== 'api' && pid !== 'claude.ai' && pid !== 'gemma') g.setSetting('villageAi', 'player');
    if (this.villageAiEl?.isConnected) this.villageAiEl.replaceWith(this.villageAiRow());
    this.refreshDeps();
    this.refreshStatus();
    this.ui.title?.refreshMindLine?.();
  }

  // The status line follows the brain while the panel is open (busy, errors, provider).
  update(dt) {
    if (!this.isOpen()) return;
    this.statusT = (this.statusT || 0) + dt;
    if (this.statusT < 0.5) return;
    this.statusT = 0;
    this.refreshStatus();
    this.refreshActions();
  }

  refreshStatus() {
    if (!this.statusEl) return;
    const st = safe(() => this.game.brain?.status?.()) || {};
    const problem = problemWords(st.lastError);
    setText(this.statusEl, `Right now: ${st.label || 'her offline mind'}${st.busy ? ' (thinking…)' : ''}${problem ? `. Last problem: ${problem}.` : ''}`);
    this.statusEl.dataset.provider = st.provider || 'local';
  }

  // What is not available here, and why: [disabled, why] for a key, or null.
  blocked(key) {
    const g = this.game;
    const s = g.settings || {};
    const rt = g.runtime;
    switch (key) {
      case 'cloudSave':
        return rt?.db && rt?.user ? null : 'Only when you play on claude.ai.';
      case 'modelTier':
        return s.brain === 'apikey' || s.brain === 'local' ? 'Used when her mind is Claude on claude.ai.' : null;
      case 'voiceVol':
        return s.voices === false ? 'Turn on spoken scenes first.' : null;
      case 'uiSize':
        return this.ui?.isTouch ? 'With touch, the sizes are set for your fingers: Controls → Button size.' : null;
      case 'deathMode':
        return safe(() => g.survival?.isFallen?.(g.player), false) ? 'Not while you lie bleeding. Ask again once you are on your feet.' : null;
      default:
        return null;
    }
  }

  // Rows whose availability follows another setting, updated in place (focus stays put).
  refreshDeps() {
    if (!this.panel) return;
    for (const row of this.panel.body.querySelectorAll('.set-row[data-setting]')) {
      const key = row.dataset.setting;
      const def = SETTING_ROWS[key];
      if (!def) continue;
      const why = this.blocked(key);
      const ctl = row.querySelector('input, select');
      if (ctl) ctl.disabled = !!why;
      row.classList.toggle('is-disabled', !!why);
      const note = row.querySelector('.set-note');
      if (note) setText(note, why || this.noteFor(key));
    }
  }

  noteFor(key) {
    const def = SETTING_ROWS[key];
    if (!def) return '';
    return def.note || '';
  }

  name() {
    return this.game.settings?.companionName || 'Lyra';
  }

  render() {
    const body = this.panel.body;
    const keepScroll = {};
    for (const pane of body.querySelectorAll('.set-pane')) keepScroll[pane.dataset.tab] = pane.scrollTop;
    clear(body);
    body.classList.add('settings-body');
    this.tabButtons = {};
    this.panes = {};
    const tabs = h('div', { class: 'tabs settings-tabs', role: 'tablist', 'aria-label': 'Settings' });
    const panes = h('div', { class: 'set-panes' });
    for (const t of SETTINGS_TABS) {
      const b = h('button', { type: 'button', class: 'tab set-tab', role: 'tab', id: `set-tab-${t.id}`, 'data-tab': t.id, 'aria-controls': `set-pane-${t.id}`, 'aria-selected': 'false', tabindex: '-1' }, icon(t.icon, 'set-tab-ico'), h('span', { class: 'set-tab-label', text: t.label }));
      b.addEventListener('click', () => this.showTab(t.id, true));
      b.addEventListener('keydown', (e) => this.tabKey(e, t.id));
      this.tabButtons[t.id] = b;
      tabs.append(b);
      const pane = h('div', { class: 'set-pane', role: 'tabpanel', id: `set-pane-${t.id}`, 'data-tab': t.id, 'aria-labelledby': `set-tab-${t.id}`, hidden: true });
      const groups = h('div', { class: 'set-groups' });
      for (const g of layoutFor(this.game)[t.id] || []) groups.append(this.groupEl(g));
      pane.append(groups);
      this.panes[t.id] = pane;
      panes.append(pane);
    }
    body.append(tabs, panes);
    this.showTab(this.tab);
    for (const [id, top] of Object.entries(keepScroll)) if (this.panes[id]) this.panes[id].scrollTop = top;
    this.refreshDeps();
    this.refreshStatus();
    this.refreshActions();
  }

  showTab(id, focus = false) {
    if (!this.panes?.[id]) return;
    this.tab = id;
    for (const [tid, b] of Object.entries(this.tabButtons)) {
      const on = tid === id;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('active', on);
      this.panes[tid].hidden = !on;
    }
    if (focus) this.tabButtons[id].focus();
  }

  // Left and right walk the tabs, Home and End jump to the ends (the tablist pattern).
  tabKey(e, id) {
    const i = SETTINGS_TABS.findIndex((t) => t.id === id);
    const n = SETTINGS_TABS.length;
    let j = -1;
    if (e.key === 'ArrowRight') j = (i + 1) % n;
    else if (e.key === 'ArrowLeft') j = (i - 1 + n) % n;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = n - 1;
    if (j < 0) return;
    e.preventDefault();
    e.stopPropagation();
    this.showTab(SETTINGS_TABS[j].id, true);
  }

  groupEl(g) {
    const sec = h('section', { class: `set-group set-group-${g.id}` }, h('h3', { class: 'set-group-title', text: g.title }));
    if (g.note) sec.append(h('p', { class: 'set-group-note', text: g.note }));
    if (g.id === 'lyra') {
      this.statusEl = h('p', { class: 'brain-status', role: 'status' });
      sec.append(this.statusEl);
    }
    for (const key of g.keys) sec.append(this.rowFor(key));
    for (const id of g.actions || []) sec.append(this.actionRow(id));
    if (g.howTo) sec.append(this.howToRow());
    return sec;
  }

  // ---------- Practice (Game tab): action rows, each behind ui.confirm ----------

  // Why an action cannot be used now (greyed, the note says it), or null.
  actionBlocked(id) {
    const g = this.game;
    const P = g.player;
    if (id === 'backupMind') return g.state === 'playing' && (g.lyra || g.companion)?.mind ? null : 'Start or continue a journey first.';
    if (g.state !== 'playing' || !P) return 'Start or continue a journey first.';
    if (safe(() => g.survival?.isFallen?.(P), false) || P.downed) return 'Not while you lie bleeding. Ask again once you are on your feet.';
    if (id === 'resetPoints') {
      if (!g.progression?.resetPoints) return 'Not in this build.';
      if (!(g.progression.spent?.() > 0)) return 'You have not spent any points yet.';
    }
    if (id === 'trialMagic' && typeof g.magic?.startTrial !== 'function') return 'Not in this build.';
    if (id === 'freePoints' && typeof g.progression?.startFree !== 'function') return 'Not in this build.';
    return null;
  }

  // Settings → Minds → Back up (round 14b: the Mind panel's Data tab is gone; nobody's mind
  // is edited, imported or reset from the interface). A file through the runtime's
  // downloads, else the browser's own download.
  backupMind() {
    const g = this.game;
    const data = safe(() => g.save?.exportMind?.(), '') || '';
    if (!data) {
      this.ui.toast('There is nothing to back up yet.', 'info');
      return;
    }
    const name = String(g.settings?.companionName || 'lyra').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const filename = `${name}-mind-day${g.clock?.day || 1}.json`;
    const rt = g.runtime;
    const done = () => this.ui.toast('Her mind is saved to a file. Keep it somewhere safe.', 'good', { title: 'Backed up' });
    if (rt?.downloads?.save) {
      rt.downloads.save({ filename, data }).then(done, () => this.ui.toast('The file could not be saved here.', 'warn'));
      return;
    }
    try {
      const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      done();
    } catch {
      this.ui.toast('The file could not be saved here.', 'warn');
    }
  }

  actionRow(id) {
    const def = ACTION_ROWS[id];
    const label = h('span', { class: 'set-label' });
    const note = h('span', { class: 'set-note' });
    const b = button(def.button, { cls: 'btn-small', onClick: () => this.runAction(id) });
    const row = h('div', { class: 'set-row set-action', 'data-action': id }, h('span', { class: 'set-main' }, label, note), h('span', { class: 'set-ctl' }, b));
    row._parts = { label, note, b };
    this.paintAction(row);
    return row;
  }

  paintAction(row) {
    const id = row.dataset.action;
    const def = ACTION_ROWS[id];
    const { label, note, b } = row._parts;
    const why = this.actionBlocked(id);
    const on = id === 'freePoints' ? !!this.game.progression?.free : !!this.game.magic?.trial;
    if (id === 'trialMagic' || id === 'freePoints') {
      setText(label, `${def.label}: ${on ? 'On' : 'Off'}`);
      setText(b, on ? 'Turn off' : 'Turn on');
      row.classList.toggle('is-on', on);
    } else {
      setText(label, def.label);
      const n = this.game.progression?.spent?.() || 0;
      setText(b, n > 0 ? `Reset ${n}` : def.button);
    }
    setText(note, why || def.note);
    b.disabled = !!why;
    row.classList.toggle('is-disabled', !!why);
  }

  refreshActions() {
    if (!this.panel) return;
    for (const row of this.panel.body.querySelectorAll('.set-row[data-action]')) this.paintAction(row);
  }

  async runAction(id) {
    const ui = this.ui;
    const g = this.game;
    if (this.actionBlocked(id)) return this.refreshActions();
    if (id === 'backupMind') return this.backupMind();
    if (id === 'resetPoints') {
      const n = g.progression.spent();
      const free = !!g.progression.free;
      const text = free ? `All ${n} free point${n === 1 ? '' : 's'} come off. The points you really spent come back when Free stat points is turned off.` : `All ${n} point${n === 1 ? '' : 's'} come back to spend again. Your level, gear and weaves stay.`;
      const ok = await ui.confirm({ title: 'Reset stat points?', text, yes: 'Reset them', danger: true });
      if (!ok) return this.refreshActions();
      const r = g.progression.resetPoints();
      if (r.ok && free) ui.toast('Every stat is back to where it started. Raise them again on your Character sheet.', 'good', { title: 'Stat points reset' });
      else if (r.ok) ui.toast(`${r.points} point${r.points === 1 ? '' : 's'} back to spend. Open your Character sheet to spend them.`, 'good', { title: 'Stat points reset' });
      else ui.toast(r.reason, 'warn');
    } else if (id === 'freePoints') {
      const pr = g.progression;
      if (!pr.free) {
        const ok = await ui.confirm({
          title: 'Free stat points?',
          text: 'Every stat can be raised as far as you like, free, until you turn it off here. Off puts back exactly the points you really spent; levels you gain meanwhile keep their points for you.',
          yes: 'Turn it on',
          danger: true,
        });
        if (!ok) return this.refreshActions();
        if (pr.startFree()) ui.toast(`Raise anything you like on your Character sheet (${ui.isTouch ? 'tap your health bars, top left' : 'C, or click your card'}). Settings → Game turns it off.`, 'good', { title: 'Free stat points' });
      } else {
        const ok = await ui.confirm({
          title: 'Stop free stat points?',
          text: 'Your stats go back to the points you really spent. Points your levels gave and you have not spent wait on your Character sheet.',
          yes: 'Turn it off',
          danger: true,
        });
        if (!ok) return this.refreshActions();
        if (pr.endFree()) {
          const n = pr.unspent();
          ui.toast(n > 0 ? `Back to the points you spent. ${n} point${n === 1 ? '' : 's'} wait on your Character sheet.` : 'Back to the points you spent.', 'info', { title: 'Free stat points off' });
        }
      }
      try {
        g.save?.save?.('auto');
      } catch {
        /* saving is best-effort here */
      }
    } else if (id === 'trialMagic') {
      const m = g.magic;
      if (!m.trial) {
        const ok = await ui.confirm({
          title: 'Try all magic?',
          text: 'Every shape, essence, twist and price opens, with six weave slots, until you turn it off here. Off brings back only what you have earned; anything you earn meanwhile is kept. Prices still cost what they say: the end of Berserk can still end your story.',
          yes: 'Turn it on',
          danger: true,
        });
        if (!ok) return this.refreshActions();
        if (m.startTrial()) ui.toast(`Everything is open: try it in the Spellbook (${ui.isTouch ? 'Menu → Spellbook, or + New' : 'B, or Menu → Spellbook'}). Settings → Game turns it off.`, 'good', { title: 'Trying all magic' });
      } else {
        const ok = await ui.confirm({
          title: 'Stop trying all magic?',
          text: 'Back to what you have earned. Your own weaves return to their slots; weaves made with borrowed parts wait in the Spellbook. Prices still running that you have not earned end now.',
          yes: 'Turn it off',
          danger: true,
        });
        if (!ok) return this.refreshActions();
        if (m.endTrial()) ui.toast('Back to the magic you have earned.', 'info', { title: 'Trial over' });
      }
      try {
        g.save?.save?.('auto');
      } catch {
        /* saving is best-effort here */
      }
    }
    this.refreshActions();
  }

  rowFor(key) {
    if (key === 'brain') return this.brainRow();
    if (key === 'villageAi') return this.villageAiRow();
    if (key === 'gemmaFast' || key === 'gemmaDeep' || key === 'gemmaLast') return document.createDocumentFragment(); // drawn in googleBlock
    if (key === 'apiModel') return h('div', { class: 'mind-keys' }, this.googleBlock(), this.apiKeyBlock()); // fix round 4: Google AI Studio first
    const def = SETTING_ROWS[key];
    if (!def) return h('div', { class: 'set-row', 'data-setting': key, text: key });
    const label = def.label;
    if (def.kind === 'toggle') return this.toggleRow(label, key, def.on);
    if (def.kind === 'range') return this.rangeRow(label, key);
    if (def.kind === 'select') return this.selectRow(label, key, def.options, def.fallback ?? def.options[0][0]);
    return this.textRow(label, key, def.max);
  }

  // One row: the label and its one-line note on the left, the control on the right.
  row(key, kind, label, control) {
    const id = `set-${key}-${++rowSeq}`;
    control.id = id;
    const note = h('span', { class: 'set-note', text: this.noteFor(key) });
    return h('div', { class: `set-row set-${kind}`, 'data-setting': key }, h('label', { class: 'set-main', for: id }, h('span', { class: 'set-label', text: label }), note), h('span', { class: 'set-ctl' }, control));
  }

  toggleRow(label, key, onByDefault = false) {
    const s = this.game.settings;
    const input = h('input', { type: 'checkbox', class: 'switch', checked: onByDefault ? s[key] !== false : !!s[key] });
    input.addEventListener('change', () => this.set(key, input.checked));
    return this.row(key, 'toggle', label, input);
  }

  rangeRow(label, key) {
    const s = this.game.settings;
    const v = Math.round((Number(s[key] ?? DEFAULT_SETTINGS[key]) || 0) * 100);
    const out = h('output', { class: 'num', text: `${v}%` });
    const input = h('input', { type: 'range', min: '0', max: '100', step: '1', value: String(v) });
    input.addEventListener('input', () => {
      out.textContent = `${input.value}%`;
      this.set(key, Number(input.value) / 100);
    });
    input.addEventListener('change', () => this.game.audio?.play('ui_click'));
    const r = this.row(key, 'range', label, input);
    r.querySelector('.set-ctl').append(out);
    return r;
  }

  selectRow(label, key, options, fallback = options[0]?.[0]) {
    const s = this.game.settings;
    const sel = h('select', { class: 'field' });
    const cur = s[key] ?? fallback;
    for (const [v, text] of options) {
      const o = h('option', { value: String(v), text });
      if (String(cur) === String(v)) o.selected = true;
      sel.append(o);
    }
    sel.addEventListener('change', () => {
      const raw = sel.value;
      const num = Number(raw);
      this.set(key, typeof options[0][0] === 'number' && Number.isFinite(num) ? num : raw);
    });
    return this.row(key, 'select', label, sel);
  }

  textRow(label, key, max = 24) {
    const s = this.game.settings;
    const input = h('input', { type: 'text', class: 'field', maxlength: String(max), value: s[key] || '', autocomplete: 'off', spellcheck: 'false' });
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') input.blur();
    });
    input.addEventListener('change', () => {
      const v = input.value.trim().slice(0, max);
      if (!v) {
        input.value = s[key] || '';
        return;
      }
      this.set(key, v);
      if (key === 'companionName') this.refreshDeps();
    });
    return this.row(key, 'text', label, input);
  }

  // Which mind drives Lyra (a radio list; the status line sits above it).
  brainRow() {
    const s = this.game.settings;
    const choices = h('div', { class: 'choice-list set-row set-radio', 'data-setting': 'brain', role: 'radiogroup', 'aria-label': `Which mind drives ${this.name()}` });
    for (const [id, label, note] of BRAIN_CHOICES) {
      const input = h('input', { type: 'radio', name: 'brain', value: id, checked: s.brain === id });
      input.addEventListener('change', () => {
        if (!input.checked) return;
        this.set('brain', id);
        const det = this.panel?.body.querySelector('.api-key');
        if (det && id === 'apikey') det.open = true;
      });
      choices.append(h('label', { class: 'choice' }, input, h('span', { class: 'choice-text' }, h('span', { class: 'choice-label', text: label }), h('span', { class: 'choice-note', text: note }))));
    }
    return choices;
  }

  // Ask the old address (localhost:5173, Antigravity's play.bat) for the key it keeps; the move
  // page posts it to this address only, and it is taken only while none is saved here.
  bringKey(statusEl, keyField) {
    if (this._bringing) return;
    const g = this.game;
    const done = (text, tone) => {
      this._bringing = false;
      window.removeEventListener('message', onMsg);
      clearTimeout(timer);
      this.ui.toast(text, tone);
    };
    const onMsg = (e) => {
      if (e.origin !== OLD_ORIGIN) return;
      const r = acceptMove(e, localStorage, { keyOnly: true });
      if (!r.keyMoved) {
        done(r.why === 'has_key' ? 'A key is saved here already; nothing was moved.' : 'No API key is kept at localhost:5173. Paste yours above.', 'warn');
        return;
      }
      g.apiKey = loadApiKey();
      g.bus?.emit('settings_changed', { key: 'apiKey', value: true });
      if (keyField) keyField.placeholder = '•••••••• saved in this browser';
      setText(statusEl, 'Key saved in this browser.');
      this.reinitBrain();
      done('Your API key is here now: Claude answers again.', 'good');
    };
    window.addEventListener('message', onMsg);
    const win = moveRequest(window);
    this._bringing = true;
    const timer = setTimeout(() => done(win ? 'Nothing came from localhost:5173. Start the game with play.bat and try again within ten minutes.' : 'The browser blocked the small window. Allow pop-ups for this page and try again.', 'warn'), 12000);
  }

  // Fix round 4, item 5 (§57.6): Google AI Studio (Gemma). The key is kept like the Claude key (this
  // browser only, never a setting or a save, never shown); two model boxes; "Find models" fills them
  // from the models the key can use; "Test key" asks once down the same path.
  googleBlock() {
    const g = this.game;
    const s = g.settings;
    const keyField = h('input', { type: 'password', class: 'field mono google-key', autocomplete: 'off', spellcheck: 'false', placeholder: g.googleKey ? '•••••••• saved in this browser' : 'AIza…', 'aria-label': 'Google AI Studio key' });
    const keyStatus = h('span', { class: 'set-note google-key-status', text: g.googleKey || loadGoogleKey() ? 'A key is saved in this browser.' : 'No key saved.' });
    const out = h('span', { class: 'set-note google-out', text: '' });
    const saveKey = button('Save key', {
      cls: 'btn-ember btn-small google-save',
      onClick: () => {
        const v = keyField.value.trim();
        if (!v) return;
        saveGoogleKey(v);
        g.googleKey = v;
        g.bus?.emit('settings_changed', { key: 'googleKey', value: true }); // never the key itself
        keyField.value = '';
        keyField.placeholder = '•••••••• saved in this browser';
        setText(keyStatus, 'Key saved in this browser.');
        if (g.brain?.providers?.gemma) g.brain.providers.gemma.rejectedKey = null;
        this.reinitBrain();
        this.ui.toast('Google AI Studio key saved in this browser only.', 'good');
      },
    });
    const clearKey = button('Forget', {
      cls: 'btn-ghost btn-small google-forget',
      onClick: () => {
        saveGoogleKey('');
        g.googleKey = '';
        g.bus?.emit('settings_changed', { key: 'googleKey', value: false });
        keyField.value = '';
        keyField.placeholder = 'AIza…';
        setText(keyStatus, 'No key saved.');
        this.reinitBrain();
      },
    });
    clearKey.addEventListener('mousedown', (e) => e.preventDefault());
    keyField.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') saveKey.click();
    });
    keyField.addEventListener('change', () => {
      if (keyField.value.trim()) saveKey.click();
    });
    const field = (key, label, aria) => {
      const f = h('input', { type: 'text', class: `field mono gemma-${key}`, value: String(s[key] || ''), placeholder: 'Found from your key', spellcheck: 'false', autocomplete: 'off', 'aria-label': aria });
      f.addEventListener('keydown', (e) => e.stopPropagation());
      f.addEventListener('change', () => {
        this.set(key, f.value.trim());
        showPlan();
      });
      return { f, row: h('label', { class: 'set-row gemma-model-row' }, h('span', { class: 'set-label', text: label }), f) };
    };
    const fast = field('gemmaFast', 'Fast model (everyday talk)', 'Fast model for everyday talk');
    const deep = field('gemmaDeep', 'Deep model (big moments)', 'Deep model for the big moments');
    const last = field('gemmaLast', 'Last try (weakest model)', 'The weakest model, for the last try');
    // After Version 31 (the author: "I want to see exactly what choice I have set"): the order of
    // the five tries, as the game will make them, from the boxes (and the key's list once found).
    const planEl = h('p', { class: 'set-note gemma-plan', text: '' });
    const showPlan = () => {
      const p = safe(() => g.brain?.providers?.gemma, null);
      const m = p ? p.models() : { fast: fast.f.value.trim() || null, deep: deep.f.value.trim() || null, last: last.f.value.trim() || null };
      const say = (seq) => (seq.length ? seq.map((x, i) => `${i + 1}. ${x}`).join('  ') : 'no model yet: press Find models, or type them');
      const after = ' If all five fail: Claude (claude.ai, or your Claude key with credit), then the offline rules.';
      setText(planEl, `What you wait for is tried up to five times. Your words at the stones, dreams and the raid chat: ${say(triesFrom({ primary: m.deep, other: m.fast, last: m.last }))}. Orders to your servant: ${say(triesFrom({ primary: m.fast, other: m.deep, last: m.last }))}. Thoughts nobody asked for get two tries, no waiting: ${say([...new Set(triesFrom({ primary: m.fast, other: m.deep, last: m.last }))].slice(0, 2))}.${after}`);
    };
    showPlan();
    const busy = (t) => setText(out, t);
    const find = button('Find models', {
      cls: 'btn-ghost btn-small gemma-find',
      onClick: async () => {
        const p = safe(() => g.brain?.providers?.gemma, null);
        if (g.runtime?.hostPresent) return busy(offlineWords('google_in_host'));
        if (!g.googleKey || !p) return busy('No key saved yet: paste it above first.');
        busy('Asking Google AI Studio for your models…');
        try {
          const list = await p.listModels({ fresh: true });
          const pk = pickGemma(list);
          const n = list.filter((m) => /gemma/i.test(m.name || '')).length;
          if (!pk.fast && !pk.deep) return busy(`Your key lists ${list.length} models, none of them Gemma. Type the ones you want.`);
          // The player's boxes win: only empty boxes are filled.
          if (!String(s.gemmaFast || '').trim() && pk.fast) {
            this.set('gemmaFast', pk.fast);
            fast.f.value = pk.fast;
          }
          if (!String(s.gemmaDeep || '').trim() && pk.deep) {
            this.set('gemmaDeep', pk.deep);
            deep.f.value = pk.deep;
          }
          const lite = pickLite(list);
          if (!String(s.gemmaLast || '').trim() && lite) {
            this.set('gemmaLast', lite);
            last.f.value = lite;
          }
          showPlan();
          busy(`Found ${n} Gemma model${n === 1 ? '' : 's'} for your key. Fast: ${fast.f.value || pk.fast}. Deep: ${deep.f.value || pk.deep}. Last try: ${last.f.value || lite || 'none found (type one, e.g. a Flash-Lite)'}.`);
        } catch (e) {
          busy(`${offlineWords(e?.code) || 'Google AI Studio did not answer.'}${e?.reason ? ` Google said: "${e.reason}"` : ''}`);
        }
      },
    });
    const test = button('Test key', {
      cls: 'btn-ghost btn-small gemma-test',
      onClick: async () => {
        const p = safe(() => g.brain?.providers?.gemma, null);
        if (g.runtime?.hostPresent) return busy(offlineWords('google_in_host'));
        if (!g.googleKey || !p?.probe) return busy('No key saved yet: paste it above first.');
        if (this._gTesting) return;
        this._gTesting = true;
        busy('Asking Gemma…');
        try {
          const r = await p.probe();
          const secs = (r.ms / 1000).toFixed(1);
          showPlan();
          busy(r.ok ? `Your key works: ${r.model} answered in ${secs} s.` : `${offlineWords(r.code) || 'Gemma did not answer.'}${r.reason ? ` Google said: "${r.reason}"${r.status ? ` (${r.status})` : ''}.` : ''}`);
        } finally {
          this._gTesting = false;
        }
      },
    });
    const where = safe(() => window.location.host || window.location.origin, '') || 'this address';
    return h(
      'details',
      { class: 'google-key-block', open: s.brain === 'gemma' || !!g.googleKey },
      h('summary', { text: 'Gemma, with your Google AI Studio key' }),
      h('p', { class: 'set-note', text: 'Get a key at aistudio.google.com (sign in, then "Get API key", then "Create API key"), and paste it here. Gemma then answers first: the fast model for everyday talk, the deep model for the big moments. What you wait for is tried five times, changing model after two tries and ending on the weakest. If none answers, Claude does, then the offline mind.' }),
      h('p', { class: 'warning', text: `Works when you play from your own computer (update.bat, then play.bat), not on the claude.ai link: a claude.ai page cannot reach Google. Kept only in this browser, for this address only (${where}); never in a save, and sent only to Google when someone thinks.${g.runtime?.hostPresent ? ' You are on claude.ai now: Gemma is off here.' : ''}` }),
      h('div', { class: 'key-row' }, keyField, saveKey, clearKey),
      keyStatus,
      fast.row,
      deep.row,
      last.row,
      planEl,
      h('div', { class: 'key-row' }, find, test),
      out,
    );
  }

  // The key (stored only in this browser, never a setting or a save) and its model.
  apiKeyBlock() {
    const g = this.game;
    const s = g.settings;
    const keyField = h('input', { type: 'password', class: 'field mono', autocomplete: 'off', spellcheck: 'false', placeholder: g.apiKey ? '•••••••• saved in this browser' : 'sk-ant-…', 'aria-label': 'Anthropic API key' });
    const keyStatus = h('span', { class: 'set-note key-status', text: g.apiKey || loadApiKey() ? 'A key is saved in this browser.' : 'No key saved.' });
    const saveKey = button('Save key', {
      cls: 'btn-ember btn-small',
      onClick: () => {
        const v = keyField.value.trim();
        if (!v) return;
        saveApiKey(v);
        g.apiKey = v;
        // The key itself never goes on the bus; listeners only learn that it changed.
        g.bus?.emit('settings_changed', { key: 'apiKey', value: true });
        keyField.value = '';
        keyField.placeholder = '•••••••• saved in this browser';
        setText(keyStatus, 'Key saved in this browser.');
        this.reinitBrain();
        this.ui.toast('API key saved in this browser only.', 'good');
      },
    });
    const clearKey = button('Forget', {
      cls: 'btn-ghost btn-small',
      onClick: () => {
        saveApiKey('');
        g.apiKey = '';
        g.bus?.emit('settings_changed', { key: 'apiKey', value: false });
        keyField.value = '';
        keyField.placeholder = 'sk-ant-…';
        setText(keyStatus, 'No key saved.');
        this.reinitBrain();
      },
    });
    keyField.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') saveKey.click();
    });
    // A key pasted and left (the panel closed, or a click elsewhere) is saved too: closing
    // Settings without pressing Save must not leave Claude offline (DESIGN §41.7).
    keyField.addEventListener('change', () => {
      if (keyField.value.trim()) saveKey.click();
    });
    // A press on Forget leaves the focus in the field: a key typed there is not saved by its
    // change a moment before Forget throws it away (with "API key saved" the last word seen).
    clearKey.addEventListener('mousedown', (e) => e.preventDefault());
    this._keyField = keyField;
    this._saveKey = saveKey;
    // On play.bat's address with no key yet: the key used at the old address can come here
    // (DESIGN §41.7), alone, without touching the game being played.
    // "Test key" (DESIGN §41.7): one tiny call down the same path, and what came back in plain
    // words, Anthropic's own reason included; never the key.
    const testOut = h('span', { class: 'set-note key-test-out', text: '' });
    const testKey = button('Test key', {
      cls: 'btn-ghost btn-small key-test',
      onClick: async () => {
        const p = safe(() => g.brain?.providers?.api, null);
        if (g.runtime?.hostPresent) {
          setText(testOut, offlineWords('key_in_host'));
          return;
        }
        if (!g.apiKey || !p?.probe) {
          setText(testOut, 'No key saved yet: paste it above first.');
          return;
        }
        if (this._testing) return;
        this._testing = true;
        setText(testOut, 'Asking Claude…');
        try {
          const r = await p.probe();
          const secs = (r.ms / 1000).toFixed(1);
          if (r.ok) {
            setText(testOut, `Your key works: Claude answered in ${secs} s.`);
            safe(() => g.brain?.noteSuccess?.());
          } else {
            const said = r.reason ? ` Anthropic said: "${r.reason}"${r.status ? ` (${r.status})` : ''}.` : r.status ? ` (${r.status})` : '';
            setText(testOut, `${offlineWords(r.code) || 'Claude did not answer.'}${said}`);
          }
        } finally {
          this._testing = false;
        }
      },
    });
    const bring = !g.apiKey && safe(() => onGameAddress(window.location, g.runtime), false)
      ? button('Bring my key from localhost:5173', { cls: 'btn-ghost btn-small key-bring', onClick: () => this.bringKey(keyStatus, keyField) })
      : null;
    // Automatic unless the player typed a model (round 16, scan #6): the newest model the key
    // may use, of the game's own family. Emptying the field goes back to Automatic.
    const typed = String(s.apiModel || '').trim();
    const modelField = h('input', { type: 'text', class: 'field mono', value: typed && typed.toLowerCase() !== AUTO_MODEL ? typed : '', placeholder: 'Automatic', spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Claude model (empty: automatic)' });
    modelField.addEventListener('keydown', (e) => e.stopPropagation());
    modelField.addEventListener('change', () => this.set('apiModel', modelField.value.trim() || AUTO_MODEL));
    const model = this.row('apiModel', 'text', 'Model', modelField);
    setText(model.querySelector('.set-note'), 'Empty: Automatic, the model the game was made with (the newest your key may use, if not that one). Or type the one you want.');
    // Kept per address (scan #37): another site on this same address could read it.
    const where = safe(() => window.location.host || window.location.origin, '') || 'this address';
    return h(
      'details',
      { class: 'api-key', open: s.brain === 'apikey' },
      h('summary', { text: 'Claude, with your own key' }),
      h('p', { class: 'warning', text: `Kept only in this browser, for this address only (${where}): any other page served from this same address could read it. Never in a save, and sent only to Anthropic when she thinks. Do not save a key on a shared computer. Keys do not work inside claude.ai.` }),
      h('div', { class: 'key-row' }, keyField, saveKey, clearKey),
      keyStatus,
      h('div', { class: 'key-row' }, testKey),
      testOut,
      bring,
      model,
    );
  }

  // 'player' (default): villagers reach Claude only when you talk to them or listen in.
  // 'always': also in the background when something in their day goes wrong (DESIGN §28),
  // through claude.ai or a key; with a key, ambient talk near you as well (§19.3).
  villageAiRow() {
    const g = this.game;
    const s = g.settings;
    const current = s.villageAi === 'always' ? 'always' : 'player';
    const pid = safe(() => g.brain?.providers?.currentId?.(), null);
    const apiReady = pid === 'api' || pid === 'gemma' || (!!g.apiKey && s.brain === 'apikey');
    const claudeReady = apiReady || pid === 'claude.ai';
    const choices = h('div', { class: 'choice-list set-row set-radio', 'data-setting': 'villageAi', role: 'radiogroup', 'aria-label': 'When villagers think with Claude' });
    const always = !claudeReady
      ? 'Needs Claude: play on claude.ai, or set "Her mind" to your own API key.'
      : `Also in the background, when something in their day goes wrong (someone missing, a shop shut): Claude works out what they do next, a few villagers per call, at most one call every 30 seconds.${apiReady ? ' Villagers near you also talk among themselves with Claude, at most once every 45 seconds. Uses your API key.' : ' Uses your claude.ai account.'} Their own reasoning takes over whenever Claude is busy or unavailable.`;
    const opts = [
      ['player', 'When you talk to them', 'Only when you say something to someone or listen in. Everything else, including how they deal with a bad day, comes from their own reasoning.'],
      ['always', 'Always', always],
    ];
    for (const [id, label, note] of opts) {
      const disabled = id === 'always' && !claudeReady;
      const input = h('input', { type: 'radio', name: 'villageAi', value: id, checked: current === id, disabled });
      input.addEventListener('change', () => {
        if (input.checked) this.set('villageAi', id);
      });
      choices.append(h('label', { class: `choice${disabled ? ' is-disabled' : ''}` }, input, h('span', { class: 'choice-text' }, h('span', { class: 'choice-label', text: label }), h('span', { class: 'choice-note', text: note }))));
    }
    this.villageAiEl = choices;
    return choices;
  }

  // The keys and buttons themselves are in How to play, for each device.
  howToRow() {
    const b = button('How to play', { icon: 'hand', cls: 'btn-small', onClick: () => this.ui.title?.openHowTo?.('controls') });
    return h('div', { class: 'set-row set-link' }, h('span', { class: 'set-main' }, h('span', { class: 'set-label', text: 'Keys and buttons' }), h('span', { class: 'set-note', text: godEye(this.game) || !this.game?.map ? 'Everything a god can do, and every key for it.' : 'Every control for touch, keyboard and gamepad.' })), h('span', { class: 'set-ctl' }, b));
  }
}
