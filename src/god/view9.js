// The god's screen, fix round 1 (DESIGN §51): a person's level (and the god's gift of levels),
// "Send to the raid", taking back one of several gifts, and the raid's group chat (a card: ✕ and
// Esc close it; text goes in through textContent only; nothing uses alert or confirm). Mixed into
// GodView (view.js).

import { h, button, clear } from '../ui/dom.js';
import { need, GRANT_COST } from './prowess.js';
import { whoAnswered } from './ask.js';
import { MAX_PER_RAID, MAX_WORDS } from './raid_chat.js';
import { powerOf } from './powers.js';

const RAID_WHY = {
  no_raid: 'No raid is on.',
  busy: 'They are still answering.',
  spent: `You have spoken to this raid ${MAX_PER_RAID} times; they have stopped listening.`,
  nobody: 'Nobody in this raid can speak.',
  ended: 'You are gone.',
};

export const Fix1View = {
  // On a person's card: their level and experience, the god's gift of levels, and the raid.
  personFix1(el, e) {
    const G = this.god;
    if (!G.faith.can(e) || e.dead) return;
    const P = G.prowess;
    const lv = P.levelOf(e);
    const xp = Math.floor(P.xpOf(e));
    const fill = h('div', { class: 'god-level-fill' });
    fill.style.width = `${Math.min(100, Math.round((xp / need(lv)) * 100))}%`;
    const cost = GRANT_COST * (lv + 1);
    const can = G.levels.canSpend(cost);
    const box = h('div', { class: 'god-level', title: 'They grow stronger by fighting (and most of all by great ones), or by your gift. Each level: more health, harder blows, a tougher hide.' }, h('div', { class: 'god-label', text: `Level ${lv}` }), h('div', { class: 'god-faith-track god-level-track' }, fill), h('small', { class: 'god-faith-num', text: `${xp} / ${need(lv)} to level ${lv + 1} · strength ${P.strength(e)}` }));
    const acts = h('div', { class: 'god-actions' });
    acts.append(button(`Make them stronger · ${cost} might`, { cls: 'god-btn god-grant-level', disabled: !can, title: can ? `Lay a level on them (level ${lv + 1})` : `You need ${cost} might`, onClick: () => {
      const r = P.grant(e, 1);
      if (!r.ok) this.game.ui?.toast?.(r.reason === 'might' ? `You need ${r.cost} might.` : 'Not them.', 'warn');
      this.renderCard();
    } }));
    const R = G.raids;
    if (R.on()) {
      const side = R.sides?.[e.id]?.side;
      const ok = R.canSendTo(e);
      acts.append(button(side === 'stand' ? 'At the raid' : 'Send to the raid', { cls: 'god-btn god-send-raid', disabled: !ok.ok, title: ok.ok ? 'Ask them to stand against the raid (they choose)' : side === 'stand' ? 'They are standing against it' : 'They cannot go', onClick: () => {
        const r = R.sendTo(e);
        if (r.ok && r.side === 'flee') this.game.ui?.toast?.(`${e.name.split(' ')[0]} would not go: they are keeping clear of it.`, 'warn', { god: true });
        this.renderCard();
      } }));
    }
    box.append(acts);
    // What they carry from a great one (item 9).
    const things = G.drops?.carriedBy?.(e) || [];
    if (things.length) box.append(h('small', { class: 'god-card-note god-carries', text: `Carries: ${things.map((x) => `${x.name}${x.atk ? ` (+${x.atk} might)` : x.def ? ` (+${x.def} armour)` : x.kind === 'relic' ? ' (a little of you in it)' : ''}`).join('; ')}` }));
    // Several gifts: take back one of the others.
    const extra = G.extra.get(e.id) || [];
    if (extra.length) {
      const row = h('div', { class: 'god-shares god-take-extra' });
      for (const x of extra) row.append(button(`Take back ${powerOf(x.power)?.name || x.power}`, { cls: 'god-share', onClick: () => {
        G.take(e, 0, x.power);
        this.renderCard();
      } }));
      box.append(row);
    }
    el.append(box);
  },

  openRaidChat() {
    this.choose = null;
    this.cancelTarget?.();
    this.card = { kind: 'raid' };
    this.renderCard();
  },

  // The raid's group chat.
  raidCard(el, close) {
    const C = this.god.raidChat;
    C.ensureRaid();
    const R = this.god.raids;
    el.append(close, h('h2', { class: 'god-card-title', text: 'The raid' }), h('p', { class: 'god-card-sub', text: R.on() ? 'Speak to everyone in it at once' : 'It is over' }));
    const members = C.members();
    const who = h('div', { class: 'god-raid-members' });
    for (const m of members) {
      const tag = m.role === 'raider' ? 'raider' : m.role === 'defender' ? 'standing' : 'keeping clear';
      const b = button(`${m.name} · ${tag}`, { cls: `god-link god-raid-member role-${m.role}`, onClick: () => (m.role === 'raider' ? this.god.cam.setFollow(m.e) : this.openPerson(m.e)) });
      who.append(b);
    }
    el.append(h('div', { class: 'god-label', text: members.length ? `In the raid · ${members.length}` : 'Nobody here can speak' }), who);
    const lines = h('div', { class: 'god-talk-lines god-raid-lines' });
    for (const l of C.lines.slice(-14)) {
      if (l.from === 'god') lines.append(h('p', { class: 'god-talk-line from-god', text: `You: ${l.text}` }));
      else lines.append(h('p', { class: `god-talk-line from-them role-${l.role}`, text: `${l.name}: ${l.text}` }, h('small', { class: `god-who god-who-${l.by === 'claude' ? 'claude' : 'offline'}`, text: ` · ${whoAnswered(l)}` })));
    }
    if (C.pending.length) lines.append(h('p', { class: 'god-talk-line god-waiting', text: `${C.pending.length} more to answer…` }));
    el.append(lines);
    requestAnimationFrame(() => (lines.scrollTop = lines.scrollHeight));
    const can = C.canSpeak();
    this.cardLive = { key: () => `${C.lines.length}|${C.pending.length}|${C.busy}|${C.members().length}|${R.on()}`, keyAt: `${C.lines.length}|${C.pending.length}|${C.busy}|${members.length}|${R.on()}` };
    if (!can.ok) {
      el.append(h('p', { class: 'god-card-note', text: C.busy ? 'They are listening…' : RAID_WHY[can.reason] || 'Not now.' }));
      return;
    }
    const input = h('input', { type: 'text', class: 'god-input god-talk-input god-raid-input', maxlength: String(MAX_WORDS), placeholder: 'Say something to all of them…', 'aria-label': 'What you say to the raid' });
    input.value = this.drafts?.raid || '';
    input.addEventListener('input', () => ((this.drafts = this.drafts || {}).raid = input.value));
    const send = async () => {
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      (this.drafts = this.drafts || {}).raid = '';
      sendBtn.disabled = true;
      this._speaking = true;
      try {
        await C.speak(text);
      } finally {
        this._speaking = false;
        if (this.card?.kind === 'raid') this.renderCard();
      }
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        send();
      }
    });
    const sendBtn = button('Speak', { cls: 'god-btn god-speak god-raid-speak', onClick: send });
    el.append(h('div', { class: 'god-talk-row' }, input, sendBtn), h('small', { class: 'god-card-note', text: `${MAX_PER_RAID - C.spoken} message${MAX_PER_RAID - C.spoken === 1 ? '' : 's'} left for this raid` }));
    void clear;
  },
};
