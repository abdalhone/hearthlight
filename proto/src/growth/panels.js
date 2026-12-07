// GROWTH's panels (proto/DESIGN.md §9; styles/growth.css): the corner chip (level, XP, the "Level
// up" reminder), the level-up 1-of-3 pick, the character panel (C) and the gear panel (I). DOM
// only: every rule lives in core.js; every action goes back through the callbacks.

import { STAT_NAMES, STAT_INFO, SLOTS, SLOT_LABEL, BAG_SIZE, gearText } from './data.js';
import { registerItemArt, itemIconURL } from '../../../src/art/items_art.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Hearthlight's item art, painted once on first use (a tiny atlas of canvases).
let atlas = null;
export function iconURL(icon) {
  if (typeof document === 'undefined') return '';
  if (!atlas) {
    const frames = new Map();
    atlas = { add: (name, list) => frames.set(name, list[0]), frame: (n) => frames.get(n) || null, has: (n) => frames.has(n) };
    try {
      registerItemArt(atlas);
    } catch (err) {
      console.error('[growth] item art', err);
    }
  }
  return itemIconURL(atlas, icon);
}
export function iconCanvas(icon) {
  iconURL(icon);
  return atlas?.frame(`icon:${icon}`) || atlas?.frame('icon:unknown') || null;
}

const KIND_LABEL = { skill: 'Skill', boon: 'Boon', ledger: 'Ledger' };

// ---- the corner chip ----
export function renderCorner(slot, g, { onLevelUp, onCharacter }) {
  let c = slot.querySelector('.tw-growth-chip');
  if (!c) {
    c = document.createElement('div');
    c.className = 'tw-growth-chip';
    c.addEventListener('pointerdown', (e) => e.stopPropagation());
    slot.prepend(c);
  }
  const frac = g.xpNext === Infinity ? 1 : Math.max(0, Math.min(1, g.xp / g.xpNext));
  const sig = `${g.level}|${g.xp}|${g.xpNext}|${g.pending}|${g.points}`;
  if (c.dataset.sig === sig) return c;
  c.dataset.sig = sig;
  c.innerHTML =
    `<button type="button" class="tw-growth-lv" title="Character (C)"><span class="tw-growth-lv-label">Lv</span><span class="tw-growth-lv-n">${g.level}</span></button>` +
    `<div class="tw-growth-xp" title="${g.xpNext === Infinity ? 'Highest level' : `${g.xp} / ${g.xpNext} XP`}"><div class="tw-growth-xp-fill" style="width:${(frac * 100).toFixed(1)}%"></div></div>` +
    (g.pending > 0 ? `<button type="button" class="tw-growth-up">Level up <span class="tw-key">${g.pending > 1 ? `×${g.pending}` : '!'}</span></button>` : '') +
    (g.points > 0 ? `<button type="button" class="tw-growth-pts" title="Spend in the character panel (C)">${g.points} point${g.points > 1 ? 's' : ''} <span class="tw-key">C</span></button>` : '');
  c.querySelector('.tw-growth-lv').addEventListener('click', onCharacter);
  c.querySelector('.tw-growth-up')?.addEventListener('click', onLevelUp);
  c.querySelector('.tw-growth-pts')?.addEventListener('click', onCharacter);
  return c;
}

// ---- the level-up pick ----
// `waiting`: how many more level-up picks wait after this one (shown, so the next card that opens
// after a short beat is no surprise).
export function pickIntroHtml(waiting = 0) {
  const more = waiting > 0 ? `<span class="tw-pick-more" data-waiting="${waiting}">${waiting} more waiting</span>` : '';
  return `<p class="tw-pick-intro">Choose one. The others are gone.${more}</p>`;
}
export function renderPick(body, offer, { waiting = 0, onPick, onReroll }) {
  body.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'tw-pick';
  wrap.innerHTML = pickIntroHtml(waiting);
  const row = document.createElement('div');
  row.className = 'tw-pick-row';
  offer.cards.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tw-pick-card tw-rarity-${c.rarity} tw-kind-${c.kind}`;
    b.dataset.card = c.id;
    b.innerHTML =
      `<span class="tw-pick-key tw-key">${i + 1}</span>` +
      `<span class="tw-pick-kind">${KIND_LABEL[c.kind]} · ${c.rarity}</span>` +
      `<span class="tw-pick-name">${esc(c.name)}</span>` +
      `<span class="tw-pick-text">${esc(c.text)}</span>` +
      `<span class="tw-pick-level">${c.max > 1 ? `Level ${c.level} of ${c.max}` : 'One level'}</span>`;
    b.addEventListener('click', () => onPick(c.id));
    row.appendChild(b);
  });
  wrap.appendChild(row);
  const foot = document.createElement('div');
  foot.className = 'tw-pick-foot';
  foot.innerHTML = offer.rerolled
    ? `<span class="tw-muted">Reroll used for this level.</span>`
    : `<button type="button" class="tw-btn tw-pick-reroll"><span class="tw-key">R</span> Reroll once</button>`;
  foot.innerHTML += `<span class="tw-muted"><span class="tw-key">1</span><span class="tw-key">2</span><span class="tw-key">3</span> pick · <span class="tw-key">Esc</span> later</span>`;
  foot.querySelector('.tw-pick-reroll')?.addEventListener('click', onReroll);
  wrap.appendChild(foot);
  body.appendChild(wrap);
}

// ---- the character panel (C) ----
export function renderCharacter(body, g, { spentNow, held, summary, ledgerAwake, onSpend, onUnspend }) {
  body.innerHTML = '';
  const w = document.createElement('div');
  w.className = 'tw-char';
  const xpLine = g.xpNext === Infinity ? 'Highest level reached' : `${g.xp} / ${g.xpNext} XP to level ${g.level + 1}`;
  let html = `<div class="tw-char-top"><div class="tw-char-lv">Level <b>${g.level}</b></div><div class="tw-char-xp">${xpLine}</div><div class="tw-char-pts${g.points ? ' tw-on' : ''}">${g.points} point${g.points === 1 ? '' : 's'} to spend</div></div>`;
  html += '<div class="tw-char-stats">';
  for (const n of STAT_NAMES) {
    const info = STAT_INFO[n];
    const v = g.stats[n];
    const lines = v ? info.lines(v, ledgerAwake) : [(ledgerAwake && info.blurbAwake) || info.blurb];
    html += `<div class="tw-char-stat" data-stat="${n}"><div class="tw-char-stat-head"><span class="tw-char-stat-name">${info.label}</span><span class="tw-char-stat-v">${v}</span>` +
      `<button type="button" class="tw-btn tw-char-minus" data-stat="${n}" ${spentNow[n] > 0 ? '' : 'disabled'} title="Take back a point spent just now">−</button>` +
      `<button type="button" class="tw-btn tw-char-plus" data-stat="${n}" ${g.points > 0 ? '' : 'disabled'} title="Spend a point">+</button></div>` +
      `<div class="tw-char-stat-lines">${lines.map((l) => `<span>${esc(l)}</span>`).join('')}</div></div>`;
  }
  html += '</div>';
  if (held.length) {
    html += `<h3 class="tw-char-h">Picked</h3><div class="tw-char-held">${held.map((c) => `<span class="tw-char-card tw-rarity-${c.rarity} tw-kind-${c.kind}" title="${esc(c.text)}">${esc(c.name)}${c.max > 1 ? ` <b>${c.level}</b>` : ''}</span>`).join('')}</div>`;
  }
  const s = summary;
  const rows = [
    ['Light damage', `+${s.add.damage || 0}`],
    ['Heavy damage', `+${s.add.heavyDamage || 0}`],
    ['Health', `+${s.add.hpMax || 0}`],
    ['Stamina', `+${s.add.staminaMax || 0}`],
    ['Swing speed', `×${(s.mul.attackSpeed ?? 1).toFixed(2)}`],
    ['Walk speed', `×${(s.mul.moveSpeed ?? 1).toFixed(2)}`],
  ];
  html += `<h3 class="tw-char-h">All together</h3><div class="tw-char-sum">${rows.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}</div>`;
  w.innerHTML = html;
  w.querySelectorAll('.tw-char-plus').forEach((b) => b.addEventListener('click', () => onSpend(b.dataset.stat)));
  w.querySelectorAll('.tw-char-minus').forEach((b) => b.addEventListener('click', () => onUnspend(b.dataset.stat)));
  body.appendChild(w);
}

// ---- the gear panel (I) ----
export function renderGear(body, g, { selected, onSelect, onEquip, onUnequip, onDiscard }) {
  body.innerHTML = '';
  const w = document.createElement('div');
  w.className = 'tw-gear';
  const tile = (item, extra = '') =>
    item
      ? `<button type="button" class="tw-gear-tile tw-rarity-${item.rarity}${selected === item.id ? ' tw-sel' : ''}" data-item="${item.id}" ${extra} title="${esc(item.name)}: ${esc(item.text)}"><img alt="" src="${iconURL(item.icon)}"></button>`
      : `<div class="tw-gear-tile tw-empty" ${extra}></div>`;
  let html = '<div class="tw-gear-slots">';
  for (const s of SLOTS) html += `<div class="tw-gear-slot"><div class="tw-gear-slot-label">${SLOT_LABEL[s]}</div>${tile(g.slots[s], `data-slot="${s}"`)}</div>`;
  html += '</div>';
  html += `<div class="tw-gear-bag-label">Bag <span class="tw-muted">${g.bag.length} / ${BAG_SIZE}</span></div><div class="tw-gear-bag">`;
  for (let i = 0; i < BAG_SIZE; i++) html += tile(g.bag[i]);
  html += '</div>';
  const sel = selected ? g.find(selected) : null;
  if (sel) {
    const worn = g.slots[sel.slot];
    const isWorn = worn && worn.id === sel.id;
    html += `<div class="tw-gear-info tw-rarity-${sel.rarity}"><div class="tw-gear-name">${esc(sel.name)}</div><div class="tw-gear-meta">${SLOT_LABEL[sel.slot]} · ${sel.rarity}</div><div class="tw-gear-text">${esc(sel.text)}</div>`;
    if (!isWorn && worn) html += `<div class="tw-gear-vs tw-muted">Now worn: ${esc(worn.name)} (${esc(gearText(worn.mods))})</div>`;
    html += '<div class="tw-gear-actions">';
    html += isWorn ? `<button type="button" class="tw-btn tw-gear-unequip">Take off</button>` : `<button type="button" class="tw-btn tw-btn-primary tw-gear-equip">Equip</button><button type="button" class="tw-btn tw-gear-discard">Drop</button>`;
    html += '</div></div>';
  } else {
    html += `<p class="tw-gear-info tw-muted">Click a piece to see it. Click it again to equip it.</p>`;
  }
  w.innerHTML = html;
  w.querySelectorAll('.tw-gear-tile[data-item]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.item;
      const item = g.find(id);
      const worn = item && g.slots[item.slot]?.id === id;
      if (selected === id && !worn) onEquip(id);
      else onSelect(id);
    }),
  );
  w.querySelector('.tw-gear-equip')?.addEventListener('click', () => onEquip(sel.id));
  w.querySelector('.tw-gear-unequip')?.addEventListener('click', () => onUnequip(sel.slot));
  w.querySelector('.tw-gear-discard')?.addEventListener('click', () => onDiscard(sel.id));
  body.appendChild(w);
}
