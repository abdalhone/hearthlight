// Notices (round 16, DESIGN §24 and §41.4; the author: "A bell button with a label in the
// corner, removed from the Menu. H works the same way."): the log of every notice the game
// raised, newest first, behind one bell in the HUD's corner (and H on a computer).
//   - Never while you are down: H is then the call for help (death_view.js), exactly as in
//     Version 12, and the bell steps aside; Notices open when you fall closes.
//   - Each notice is stamped with the game's own clock (the day and the hour it was raised)
//     and says how long ago that was in game time, kept up to date while the panel is open.
//   - The last NOTICE_KEEP notices are saved with the game (a plugin of their own, so a
//     reload, a sleep or a quit to the title keeps them).
// Pure helpers first (unit-tested without a browser), then the panel and the plugin.

import { h, icon, clear, setText } from './dom.js';
import { makePanel } from './modal.js';
import { DAY_SECONDS } from '../core/constants.js';

export const NOTICE_KEEP = 50;
export const NOTICE_ICON = { info: 'scroll', good: 'star', warn: 'heart', quest: 'scroll', lyra: 'mind', item: 'bag' };
const KINDS = new Set(Object.keys(NOTICE_ICON));
const GAME_MINUTE = DAY_SECONDS / (24 * 60); // clock units in one in-game minute
const REFRESH = 0.5; // s between refreshes of an open panel

function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

// The game clock now (clock.t: game seconds since day 1, 00:00), or null without one.
export function gameNow(game) {
  const t = game?.clock?.t;
  return Number.isFinite(t) ? t : null;
}

// What a notice raised now is stamped with.
export function stampNotice(game, { text, kind = 'info', title = null } = {}) {
  return { text: String(text ?? ''), kind: KINDS.has(kind) ? kind : 'info', title: title || null, gt: gameNow(game) };
}

// "7:42 PM" at clock time t; "Day 3, 7:42 PM" when that was not today.
export function noticeClock(t, now = null) {
  if (!Number.isFinite(t)) return '';
  const day = Math.floor(t / DAY_SECONDS) + 1;
  const hour = ((t % DAY_SECONDS) / DAY_SECONDS) * 24;
  const h24 = Math.floor(hour);
  const m = Math.floor((hour % 1) * 60);
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const hm = `${h12}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
  const today = Number.isFinite(now) ? Math.floor(now / DAY_SECONDS) + 1 : day;
  return day === today ? hm : `Day ${day}, ${hm}`;
}

// How long ago, in game time: "just now", "12 min ago", "3 h ago", "yesterday", "4 days ago".
export function noticeAgo(t, now) {
  if (!Number.isFinite(t) || !Number.isFinite(now)) return '';
  const mins = Math.max(0, (now - t) / GAME_MINUTE);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${Math.floor(mins)} min ago`;
  const hrs = mins / 60;
  if (hrs < 24) return `${Math.floor(hrs)} h ago`;
  const days = Math.floor(now / DAY_SECONDS) - Math.floor(t / DAY_SECONDS);
  return days <= 1 ? 'yesterday' : `${days} days ago`;
}

// The saved form: the newest NOTICE_KEEP, plain fields only.
export function serializeNotices(list) {
  return (Array.isArray(list) ? list : [])
    .slice(-NOTICE_KEEP)
    .map((n) => ({ text: String(n.text ?? '').slice(0, 400), kind: KINDS.has(n.kind) ? n.kind : 'info', title: n.title ? String(n.title).slice(0, 120) : null, gt: Number.isFinite(n.gt) ? Math.round(n.gt * 10) / 10 : null }));
}

// A saved list back, whatever shape an older or hand-edited save gave it.
export function deserializeNotices(data) {
  if (!Array.isArray(data)) return [];
  return serializeNotices(data.filter((n) => n && typeof n === 'object' && String(n.text ?? '').trim()));
}

// May the player open Notices now? Not before play, never while down (H calls for help).
export function noticesAllowed(game) {
  if (!game || game.state !== 'playing') return false;
  const p = game.player;
  if (!p) return false;
  if (p.downed) return false;
  if (safe(() => game.survival?.isFallen?.(p), false)) return false;
  return true;
}

// ---------- the panel ----------

function row(item, now) {
  const when = h('span', { class: 'notice-when' }, h('span', { class: 'notice-clock num', text: noticeClock(item.gt, now) }), h('span', { class: 'notice-ago', text: noticeAgo(item.gt, now) }));
  const body = h('div', { class: 'notice-body' }, item.title ? h('strong', { class: 'notice-title', text: item.title }) : null, h('span', { class: 'notice-text', text: item.text }));
  const li = h('li', { class: `notice-row notice-${item.kind || 'info'}` }, icon(NOTICE_ICON[item.kind] || 'scroll', 'notice-icon'), body, when);
  li._notice = item;
  return li;
}

// The panel: newest first, its times kept fresh and its list growing while it is open
// (it does not pause the world: a glance, like the chat). `panel.tick(dt)` from ui.update.
export function buildNotices(ui) {
  const panel = makePanel({ id: 'notices', title: 'Notices', subtitle: 'What the game told you, newest first', iconName: 'bell', cls: 'panel-small panel-notices' });
  const list = h('ol', { class: 'notices-list', 'aria-label': 'Notices, newest first' });
  const empty = h('p', { class: 'muted notices-empty', text: 'No notices yet.' });
  panel.body.append(empty, list);
  let shown = -1;
  let wait = 0;
  const render = () => {
    const hist = ui?.toasts?.history || [];
    const now = gameNow(ui?.game);
    const ver = ui?.toasts?.historyVersion ?? hist.length;
    if (ver !== shown) {
      shown = ver;
      clear(list);
      for (let i = hist.length - 1; i >= 0; i--) list.append(row(hist[i], now));
      empty.hidden = hist.length > 0;
      list.hidden = !hist.length;
      return;
    }
    for (const li of list.children) {
      const n = li._notice;
      if (!n) continue;
      setText(li.querySelector('.notice-ago'), noticeAgo(n.gt, now));
      setText(li.querySelector('.notice-clock'), noticeClock(n.gt, now));
    }
  };
  render();
  panel.tick = (dt) => {
    wait -= dt;
    if (wait > 0) return;
    wait = REFRESH;
    render();
  };
  panel.refresh = () => {
    wait = 0;
    shown = -1;
    render();
  };
  panel.foot.append(h('button', { type: 'button', class: 'btn btn-ember', text: 'Close', onclick: () => ui.closeModal(panel) }));
  return panel;
}

// ---------- saved with the game ----------

// A plugin of its own (src/ai/plugins/registry.js shape): a new game starts with an empty
// log; a save brings its last NOTICE_KEEP back.
export function noticesPlugin(ui) {
  return {
    id: 'notices',
    install() {
      if (ui?.toasts) ui.toasts.setHistory([]);
    },
    serialize() {
      return serializeNotices(ui?.toasts?.history);
    },
    deserialize(data) {
      // The saved log, then anything raised while this save was loading (install emptied it).
      if (ui?.toasts) ui.toasts.setHistory([...deserializeNotices(data), ...(ui.toasts.history || [])]);
    },
  };
}
