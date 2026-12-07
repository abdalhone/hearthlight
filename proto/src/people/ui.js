// PEOPLE's HUD parts (proto/DESIGN.md §11, §13): the person card (slot `person`), the chat
// panel (`talk`) and the chat's Claude settings (`talk-claude`: Automatic or offline, your own
// key, Test key). Styled in styles/people.css under tw-people-… / tw-talk… classes.
// Shows a MOOD WORD only: never numbers, never what someone intends.
// Without a DOM (Node tests) every call here is inert.

import { escapeHtml } from '../ui/hud.js';

const MOOD_HINT = {
  Friendly: 'seems glad of you',
  Wary: 'keeps you at arm’s length',
  Cold: 'would rather you left',
  Hostile: 'means you harm',
};

// The person card's inner HTML (pure, for tests): a mood word and a few words for it, never
// numbers or intent. The E / Enter keys show only when they can be talked to (not while they
// fight you, not when they are down).
export function personCardHtml(e, { mood, role, talking = false, canTalk = true } = {}) {
  return `<div class="tw-people-card" data-person="${escapeHtml(e.id)}" data-mood="${mood}">
      <div class="tw-people-name">${escapeHtml(e.name)}</div>
      <div class="tw-people-role">${escapeHtml(role)}${e.kind === 'ally' ? ' · <span class="tw-people-ally">walks with you</span>' : ''}</div>
      <div class="tw-people-mood"><span class="tw-mood-dot"></span><span class="tw-mood-word">${mood}</span><span class="tw-mood-hint">${MOOD_HINT[mood] || ''}</span></div>
      ${talking || !canTalk ? '' : '<div class="tw-people-keys"><span class="tw-key">E</span> talk <span class="tw-key">Enter</span> chat</div>'}
    </div>`;
}

// The chat's Claude settings (DESIGN §13.3, §18): who answers (Automatic or their own lines), the
// player's own API key (Save, Test, Forget; never shown back, never judged by how it starts), the
// status line. Rendered into the Settings screen's Claude section (ui/settings.js) or, without
// it, a panel of its own. onStatus(status) after each change (the chat's offline mark).
export function renderClaudeSettings(body, chat, { onStatus = null } = {}) {
  const st = chat.status();
  const set = chat.settings();
  const statusText = (s) => (s.online ? `The people’s words come from ${s.label}.` : s.words || 'Their own lines answer.');
  body.innerHTML = `<p class="tw-talk-set-status" data-online="${st.online}">${escapeHtml(statusText(st))}</p>
      <p class="tw-talk-set-where${set.onClaudeAi ? ' tw-on' : ''}">${
        set.onClaudeAi
          ? 'You are playing on claude.ai: no key is needed here. The people talk through claude.ai.'
          : 'On claude.ai no key is needed: the people talk through claude.ai. A key is for playing on your own computer (play-thornwood.bat).'
      }</p>
      <div class="tw-talk-set-row" role="radiogroup" aria-label="Who answers">
        <button type="button" class="tw-btn${set.brain !== 'local' ? ' tw-btn-primary' : ''}" data-brain="auto">Automatic</button>
        <button type="button" class="tw-btn${set.brain === 'local' ? ' tw-btn-primary' : ''}" data-brain="local">Their own lines only</button>
      </div>
      <p class="tw-muted">Automatic: Claude on claude.ai, or your own key on this computer. What anyone does is decided by the game, never by Claude.</p>
      <label class="tw-talk-set-label">Your Anthropic API key <span class="tw-muted tw-talk-set-kept">(${set.hasKey ? 'one is kept here' : 'none kept'})</span></label>
      <input class="tw-input tw-talk-key" type="password" autocomplete="off" spellcheck="false" placeholder="${set.hasKey ? 'A key is kept (type to replace it)' : 'Paste your key here'}" aria-label="Your API key">
      <div class="tw-talk-set-row">
        <button type="button" class="tw-btn" data-act="save">Save key</button>
        <button type="button" class="tw-btn" data-act="test">Test key</button>
        <button type="button" class="tw-btn" data-act="forget">Forget key</button>
      </div>
      <p class="tw-talk-set-result" aria-live="polite"></p>
      <p class="tw-muted">The key stays in this browser, on this address only, and is never shown again.</p>`;
  const result = body.querySelector('.tw-talk-set-result');
  const keyEl = body.querySelector('.tw-talk-key');
  const kept = body.querySelector('.tw-talk-set-kept');
  const refresh = () => {
    const s2 = chat.status();
    const p = body.querySelector('.tw-talk-set-status');
    p.dataset.online = String(s2.online);
    p.textContent = statusText(s2);
    kept.textContent = `(${chat.settings().hasKey ? 'one is kept here' : 'none kept'})`;
    onStatus?.(s2);
  };
  for (const b of body.querySelectorAll('[data-brain]')) {
    b.addEventListener('click', () => {
      chat.setBrain(b.dataset.brain);
      for (const o of body.querySelectorAll('[data-brain]')) o.classList.toggle('tw-btn-primary', o === b);
      refresh();
    });
  }
  const save = () => {
    if (keyEl.value.trim()) {
      chat.setKey(keyEl.value);
      keyEl.value = '';
      keyEl.placeholder = 'A key is kept (type to replace it)';
      result.textContent = 'Key saved.';
    } else if (!chat.settings().hasKey) result.textContent = 'Paste a key first.';
    refresh();
  };
  keyEl.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.stopPropagation();
      save();
    }
  });
  body.querySelector('[data-act="save"]').addEventListener('click', save);
  body.querySelector('[data-act="forget"]').addEventListener('click', () => {
    chat.forget();
    keyEl.value = '';
    keyEl.placeholder = 'Paste your key here';
    result.textContent = 'Key forgotten.';
    refresh();
  });
  body.querySelector('[data-act="test"]').addEventListener('click', async () => {
    if (keyEl.value.trim()) save();
    result.textContent = 'Testing…';
    const r = await chat.testKey();
    // a refused key: our words, then the API's own reason (never the key)
    const api = !r.ok && r.apiReason && r.apiReason !== r.reason ? ` The API said: “${r.apiReason}”` : '';
    result.textContent = r.ok ? `The key answered (${Math.round((r.ms || 0) / 100) / 10} s).` : `${r.reason || 'The key did not answer.'}${api}`;
    refresh();
  });
}

export function createPeopleUi(game, people) {
  const { hud } = game;
  let cardEl = null;
  try {
    cardEl = hud.slot('person');
  } catch {
    cardEl = null;
  }
  const dom = typeof document !== 'undefined' && !!cardEl && cardEl.nodeType === 1;
  let cardSig = '';
  let talk = null; // { handle, person, log, input, mark, mood, offlineRun }

  function card(e, { talking = false } = {}) {
    if (!dom) return;
    const canTalk = e ? people.canTalk?.(e.id) !== false : false;
    const sig = e ? `${e.id}|${people.mood(e.id)}|${talking}|${e.kind}|${canTalk}` : '';
    if (sig === cardSig) return;
    cardSig = sig;
    if (!e) {
      cardEl.innerHTML = '';
      cardEl.classList.remove('tw-on');
      return;
    }
    cardEl.innerHTML = personCardHtml(e, { mood: people.mood(e.id), role: people.roleLine(e.id), talking, canTalk });
    cardEl.classList.add('tw-on');
  }

  function statusMark(st) {
    if (!talk?.mark) return;
    talk.mark.hidden = st.online;
    talk.mark.title = st.words || '';
    talk.src.textContent = st.online ? st.label : 'their own lines';
  }

  function line(who, text, { offline = false, opener = false } = {}) {
    if (!talk?.log) return null;
    const p = document.createElement('p');
    p.className = `tw-line tw-line-${who}${opener ? ' tw-line-opener' : ''}`;
    const name = who === 'you' ? 'You' : talk.person.name.split(' ')[0];
    p.innerHTML = `<span class="tw-line-who">${escapeHtml(name)}</span><span class="tw-line-text">${who === 'you' ? '' : '“'}${escapeHtml(text)}${who === 'you' ? '' : '”'}</span>${offline ? '<button type="button" class="tw-offline-tag" title="No Claude answered: their own lines did. Open the chat’s Claude settings.">offline</button>' : ''}`;
    p.querySelector('.tw-offline-tag')?.addEventListener('click', () => openSettings());
    talk.log.appendChild(p);
    talk.log.scrollTop = talk.log.scrollHeight;
    return p;
  }

  function openChat(e, { onSend, onClose }) {
    const handle = hud.panel({
      id: 'talk',
      title: e.name,
      className: 'tw-talk',
      pauses: false,
      onClose: (why) => {
        talk = null;
        cardSig = '';
        onClose?.(why);
      },
      render(body, h) {
        if (!dom || !body || body.nodeType !== 1) return;
        body.innerHTML = `<div class="tw-talk-head">
            <span class="tw-talk-mood" data-mood="${people.mood(e.id)}"><span class="tw-mood-dot"></span><span class="tw-mood-word">${people.mood(e.id)}</span></span>
            <span class="tw-talk-src">…</span>
            <button type="button" class="tw-offline-mark" hidden>offline</button>
            <button type="button" class="tw-talk-claude" title="How the chat reaches Claude">Claude…</button>
          </div>
          <div class="tw-talk-log" aria-live="polite"></div>
          <form class="tw-talk-form" autocomplete="off">
            <input class="tw-input" maxlength="240" placeholder="Say anything… (Enter)" aria-label="What you say">
            <button type="submit" class="tw-btn tw-btn-primary tw-talk-send">Say</button>
          </form>
          <div class="tw-talk-foot">Enter says it · Esc closes · they decide for themselves</div>`;
        talk = {
          handle: h,
          person: e,
          log: body.querySelector('.tw-talk-log'),
          input: body.querySelector('.tw-input'),
          mark: body.querySelector('.tw-offline-mark'),
          src: body.querySelector('.tw-talk-src'),
          mood: body.querySelector('.tw-talk-mood'),
          send: body.querySelector('.tw-talk-send'),
          offlineRun: false,
        };
        talk.mark.addEventListener('click', () => openSettings());
        body.querySelector('.tw-talk-claude').addEventListener('click', () => openSettings());
        const form = body.querySelector('.tw-talk-form');
        form.addEventListener('submit', (ev) => {
          ev.preventDefault();
          const said = talk?.input.value.trim();
          if (!said || talk.busy) return;
          talk.input.value = '';
          onSend(said);
        });
        // Enter in the box is the box's own: it never reaches the game's chat key.
        talk.input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') ev.stopPropagation();
        });
        setTimeout(() => talk?.input?.focus({ preventScroll: true }), 0);
      },
    });
    if (talk) statusMark(people.chatStatus());
    return handle;
  }

  function said(text) {
    line('you', text);
  }

  function pending(on) {
    if (!talk) return;
    talk.busy = !!on;
    if (talk.send) talk.send.disabled = !!on;
    talk.log?.querySelector('.tw-line-pending')?.remove();
    if (on && talk.log) {
      const p = document.createElement('p');
      p.className = 'tw-line-pending';
      p.textContent = `${talk.person.name.split(' ')[0]} considers…`;
      talk.log.appendChild(p);
      talk.log.scrollTop = talk.log.scrollHeight;
    }
  }

  function replied(person, text, { source, opener = false } = {}) {
    if (!talk || talk.person !== person) return;
    pending(false);
    const offline = source === 'offline' && !opener;
    // the first reply of each run of offline answers carries the mark
    line('them', text, { offline: offline && !talk.offlineRun, opener });
    if (!opener) talk.offlineRun = offline;
    statusMark(people.chatStatus());
    refreshMood(person);
  }

  function refreshMood(person) {
    if (talk?.mood && talk.person === person) {
      const m = people.mood(person.id);
      talk.mood.dataset.mood = m;
      talk.mood.querySelector('.tw-mood-word').textContent = m;
    }
  }

  // The chat's "Claude…" button and offline mark open the game's one Settings screen at its
  // Claude section (proto/src/ui/settings.js); without it (Node tests), the section on its own.
  function openSettings() {
    if (!dom) return null;
    if (game.settings?.open) return game.settings.open('claude', { onStatus: statusMark });
    const chat = people.chatApi();
    return hud.panel({
      id: 'talk-claude',
      title: 'Claude in the chat',
      className: 'tw-talk-settings',
      pauses: false,
      render(body) {
        renderClaudeSettings(body, chat, { onStatus: statusMark });
      },
    });
  }

  return {
    dom,
    card,
    openChat,
    said,
    pending,
    replied,
    refreshMood,
    openSettings,
    talking: () => talk?.person || null,
    reset() {
      cardSig = '';
      talk = null;
    },
  };
}
