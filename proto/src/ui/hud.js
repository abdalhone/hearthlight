// The HUD shell (proto/DESIGN.md §11): HTML over the canvas. BASE owns this file and the shell's
// look (styles/hud.css); each builder fills its own SLOT and opens its own PANELS through this
// API, styled in its own sheet. Nothing here knows about combat, people or growth.
//
//   const hud = createHud(root, { pause, resume, project });
//   hud.slot('fight')                          // an element to fill (see SLOTS)
//   hud.banner({ kicker, title, sub, tone, ms })  // the big top-centre banner (THREAT…)
//   hud.toast(text, { tone, ms })              // a short line under the banner
//   hud.popup(text, { at, tone, ms, rise, className, group, max })  // a pop-up that rises from a
//                                              // place in the world; `group` + `max`: at most `max`
//                                              // of that group at once (speech: 2), newest first
//   hud.prompt(text | null, key = 'E')         // the "E  Talk" hint at the bottom
//   hud.letterbox(on)                          // cut-in bars
//   hud.panel({ id, title, className, pauses, closable, onClose, render }) -> handle
//   hud.card({ id, kicker, title, lines, buttons, className, pauses, onClose }) -> handle
//   hud.closePanel(id) / hud.closeTop() -> bool / hud.isOpen(id) / hud.panels()
//   hud.update(dt) / hud.render(alpha)         // main.js: pop-ups follow the world
//   hud.reset()                                // a restart: every panel, pop-up and slot emptied
//
// Every panel is closable (a close button and Esc), never alert()/confirm(). A panel with
// pauses:true holds the game paused (reason 'panel:<id>') while it is open. onClose(reason) gets
// 'button' | 'escape' | 'picked' (or the owner's own word) | 'reset': 'reset' means the session is
// ending (Play again): clean up and open nothing (hud.panel() is inert during a reset). Tones: 'info',
// 'threat', 'reward', 'xp', 'loot', 'dmg', 'heal', 'ledger', 'warn'.

export const SLOTS = Object.freeze({
  fight: 'top-left: health and stamina (FIGHT)',
  foe: 'top-centre under the banner: the engaged foe (FIGHT)',
  banner: 'top-centre: banners (BASE API, anyone calls hud.banner)',
  corner: 'top-right: level, XP and the Ledger sigil (GROWTH)',
  ledger: 'right edge: the Ledger window when it pops (GROWTH)',
  person: 'bottom-left: the person card (PEOPLE)',
  chat: 'bottom-centre above the prompt: the chat box (PEOPLE)',
  prompt: 'bottom-centre: the action hint (BASE API: hud.prompt)',
  toasts: 'top-centre under the foe bar: short lines (BASE API: hud.toast)',
  quest: 'left under the fight bars: what to do now (PEOPLE: story)',
});

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export { esc as escapeHtml };

export function createHud(root, { pause = () => {}, resume = () => {}, project = null, onChange = null } = {}) {
  const doc = root.ownerDocument || document;
  const el = (tag, cls, parent) => {
    const n = doc.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  };

  const layer = el('div', 'tw-hud', root);
  const lbTop = el('div', 'tw-letterbox tw-letterbox-top', layer);
  const lbBot = el('div', 'tw-letterbox tw-letterbox-bottom', layer);
  const popLayer = el('div', 'tw-popups', layer);
  const slots = {};
  for (const name of Object.keys(SLOTS)) {
    const s = el('div', `tw-slot tw-slot-${name}`, layer);
    s.dataset.slot = name;
    slots[name] = s;
  }
  const panelLayer = el('div', 'tw-panels', root);
  const stack = []; // open panels, last = top
  const pops = [];
  let popSeq = 0;
  let bannerTimer = null;
  let resetting = false;
  let lastPrompt = '';

  function emitChange(kind, id) {
    try {
      onChange?.(kind, id);
    } catch (err) {
      console.error('[hud]', err);
    }
  }

  // the HUD's own lines that pop-ups keep clear of (only those showing something), and the side
  // panels that never pause (the chat, the Ledger window): words never sit under them. The toasts
  // and the banner too: a person's words under a toast's box left neither readable (round 2's
  // verifier B: the peddler's hail under "Ambrose gives you a healing draught…").
  // And the lines at the bottom (round 3's verifier B): the E prompt, the person card, and any
  // element over the canvas marked `data-pop-clear` (the look hint, render/aimview.js): the
  // peddler's hail a step behind you was drawn right over "Click the game to look around". Words
  // move up from what sits in the lower half of the view, down from what sits in the upper half.
  const KEEP_CLEAR = ['quest', 'fight', 'corner', 'toasts', 'banner', 'prompt', 'person'];
  function keepClear() {
    const out = [];
    for (const name of KEEP_CLEAR) {
      const sl = slots[name];
      if (!sl || !(sl.firstElementChild || sl.classList?.contains?.('tw-on'))) continue;
      const r = sl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(r);
    }
    for (const n of root.ownerDocument?.querySelectorAll?.('[data-pop-clear]') || []) {
      if (n.hidden) continue;
      const r = n.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(r);
    }
    for (const h of stack) {
      if (h.pauses || !h.el) continue;
      const r = h.el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom, panel: true });
    }
    return out;
  }
  // A pop-up group (a person's words: 'say') shows at most `max` at once, the newest first: the
  // ones before it are dimmed, and one too many fades out quickly.
  // fade: how long one too many takes to go, starting from `gone` of its strength (a ghost, never
  // a third line to read); dim: the strength of the one before the newest
  const POP = { fade: 0.3, gone: 0.45, dim: 0.55 };
  function regroup(group, max = 0) {
    const live = pops.filter((q) => q.group === group && q.fadeAt == null);
    const extra = max > 0 ? live.length - max : 0;
    live.forEach((q, i) => {
      if (i < extra) {
        q.fadeAt = q.t;
        q.end = Math.min(q.end, q.t + POP.fade);
      }
      const older = i < live.length - 1;
      if (q.older !== older) q.n.classList.toggle('tw-pop-older', (q.older = older));
    });
  }
  const hud = {
    root,
    layer,
    slot(name) {
      if (!slots[name]) throw new Error(`no HUD slot "${name}" (see SLOTS)`);
      return slots[name];
    },
    banner({ kicker = '', title = '', sub = '', tone = 'info', ms = 2800 } = {}) {
      const s = slots.banner;
      s.innerHTML = '';
      const b = el('div', `tw-banner tw-tone-${tone}`, s);
      if (kicker) el('div', 'tw-banner-kicker', b).textContent = kicker;
      if (title) el('div', 'tw-banner-title', b).textContent = title;
      if (sub) el('div', 'tw-banner-sub', b).textContent = sub;
      clearTimeout(bannerTimer);
      if (ms > 0) {
        bannerTimer = setTimeout(() => {
          b.classList.add('tw-out');
          setTimeout(() => b.remove(), 400);
        }, ms);
      }
      return b;
    },
    toast(text, { tone = 'info', ms = 2200 } = {}) {
      const t = el('div', `tw-toast tw-tone-${tone}`, slots.toasts);
      t.textContent = text;
      while (slots.toasts.children.length > 4) slots.toasts.firstChild.remove();
      setTimeout(() => {
        t.classList.add('tw-out');
        setTimeout(() => t.remove(), 400);
      }, ms);
      return t;
    },
    // at: an entity ({ pos }) or a point { x, y, z }; follows it while it lives.
    popup(text, { at = null, tone = 'info', ms = 1000, rise = 0.9, height = 1.9, className = '', group = null, max = 0 } = {}) {
      const n = el('div', `tw-pop tw-tone-${tone}${className ? ` ${className}` : ''}`, popLayer);
      n.textContent = text;
      const p = {
        n,
        at,
        t: 0,
        life: ms / 1000,
        end: ms / 1000, // gone then (sooner when its group has one too many)
        rise,
        height,
        jitter: (pops.length % 3) * 10 - 10,
        group,
        max,
        seq: ++popSeq,
        fadeAt: null,
        older: false,
      };
      pops.push(p);
      if (group) regroup(group, max);
      return n;
    },
    prompt(text, key = 'E') {
      const s = slots.prompt;
      const sig = text ? `${key}|${text}` : '';
      if (sig === lastPrompt) return; // called every step: touch the DOM only on a change
      lastPrompt = sig;
      if (!text) {
        s.innerHTML = '';
        s.classList.remove('tw-on');
        return;
      }
      s.innerHTML = `<span class="tw-key">${esc(key)}</span><span class="tw-prompt-text">${esc(text)}</span>`;
      s.classList.add('tw-on');
    },
    letterbox(on) {
      lbTop.classList.toggle('tw-on', !!on);
      lbBot.classList.toggle('tw-on', !!on);
      layer.classList.toggle('tw-cutting', !!on);
    },
    // A closable panel. render(body, handle) fills it (called once). Returns the handle:
    // { id, el, body, close(), setTitle(text) }. Opening an id that is open returns it.
    panel({ id, title = '', className = '', pauses = false, closable = true, onClose = null, render = null, modal = pauses } = {}) {
      if (!id) throw new Error('hud.panel needs an id');
      if (resetting)
        return {
          id,
          el: null,
          body: null,
          closed: true,
          close() {},
          setTitle() {},
        }; // a session is ending: open nothing
      const open = stack.find((p) => p.id === id);
      if (open) return open;
      const wrap = el('div', `tw-panel-wrap${modal ? ' tw-modal' : ''}`, panelLayer);
      const box = el('section', `tw-panel ${className}`.trim(), wrap);
      box.setAttribute('role', 'dialog');
      box.dataset.panel = id;
      const head = el('header', 'tw-panel-head', box);
      const h = el('h2', 'tw-panel-title', head);
      h.textContent = title;
      const body = el('div', 'tw-panel-body', box);
      const handle = {
        id,
        el: box,
        body,
        pauses,
        closable: true, // every panel closes (house rule); `closable:false` only hides the × (a card with its own buttons)
        closed: false,
        setTitle(t) {
          h.textContent = t;
        },
        close(reason = 'closed') {
          if (handle.closed) return;
          handle.closed = true;
          const i = stack.indexOf(handle);
          if (i >= 0) stack.splice(i, 1);
          wrap.remove();
          if (pauses) resume(`panel:${id}`);
          try {
            onClose?.(reason);
          } catch (err) {
            console.error('[hud] onClose', id, err);
          }
          emitChange('close', id);
        },
      };
      if (closable) {
        const x = el('button', 'tw-close', head);
        x.type = 'button';
        x.setAttribute('aria-label', 'Close');
        x.title = 'Close (Esc)';
        x.textContent = '×';
        x.addEventListener('click', () => handle.close('button'));
      }
      if (modal) wrap.addEventListener('pointerdown', (e) => e.stopPropagation());
      // a panel that holds the game takes the keys from a text box behind it (the chat): its own
      // keys (the pick's 1 2 3) must not type into the box
      if (modal) {
        const a = doc.activeElement;
        if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName || '') && !wrap.contains?.(a)) a.blur?.();
      }
      stack.push(handle);
      if (pauses) pause(`panel:${id}`);
      try {
        render?.(body, handle);
      } catch (err) {
        console.error('[hud] panel render', id, err);
      }
      emitChange('open', id);
      return handle;
    },
    // A big centred card (title, how-to, chapter end, pause). buttons: [{ label, primary,
    // onClick(handle) }]; a button closes the card after its onClick unless it returns false.
    card({ id, kicker = '', title = '', lines = [], buttons = [], className = '', pauses = true, onClose = null, closable = true } = {}) {
      return hud.panel({
        id,
        title: '',
        className: `tw-card ${className}`.trim(),
        pauses,
        closable,
        onClose,
        render(body, handle) {
          if (kicker) el('div', 'tw-card-kicker', body).textContent = kicker;
          if (title) el('h1', 'tw-card-heading', body).textContent = title;
          for (const line of lines) {
            const p = el('p', 'tw-card-line', body);
            if (typeof line === 'string') p.textContent = line;
            else if (line && line.html) p.innerHTML = line.html;
          }
          if (buttons.length) {
            const row = el('div', 'tw-card-buttons', body);
            for (const b of buttons) {
              const btn = el('button', `tw-btn${b.primary ? ' tw-btn-primary' : ''}`, row);
              btn.type = 'button';
              btn.textContent = b.label;
              btn.addEventListener('click', () => {
                let keep = false;
                try {
                  keep = b.onClick?.(handle) === false;
                } catch (err) {
                  console.error('[hud] card button', err);
                }
                if (!keep) handle.close('button');
              });
            }
            setTimeout(() => row.querySelector('.tw-btn-primary, .tw-btn')?.focus({ preventScroll: true }), 0);
          }
        },
      });
    },
    closePanel(id, reason = 'closed') {
      const p = stack.find((q) => q.id === id);
      if (!p) return false;
      p.close(reason);
      return true;
    },
    // Esc: close the top panel. False when none is open.
    closeTop() {
      const p = stack[stack.length - 1];
      if (!p) return false;
      p.close('escape');
      return true;
    },
    isOpen: (id) => stack.some((p) => p.id === id),
    panels: () => stack.map((p) => p.id),
    top: () => stack[stack.length - 1] || null,
    update(dt) {
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        p.t += dt;
        if (p.t >= p.end) {
          p.n.remove();
          pops.splice(i, 1);
          if (p.group) regroup(p.group);
        }
      }
    },
    render(w, h) {
      if (!project) return;
      // pop-ups (a person's words, damage, XP) never cover the HUD's own lines (the quest line,
      // the health bars, the corner): one that would is moved down to just below it
      // and two pop-ups never sit on each other (two people speaking at once): a later one that
      // would cover an earlier one moves down below it
      const clear = pops.length ? keepClear() : null;
      const placed = [];
      // the newest words first: an earlier pop-up of a group makes way for a later one; one on its
      // way out takes no room at all
      const rank = (q) => (q.fadeAt != null ? 2 : q.group ? 0 : 1);
      const order = pops.length > 1 ? [...pops].sort((a, b) => rank(a) - rank(b) || (a.group ? b.seq - a.seq : a.seq - b.seq)) : pops;
      for (const p of order) {
        const a = p.at?.pos || p.at;
        if (!a) {
          p.n.style.transform = 'translate(-50%, -50%)';
          continue;
        }
        const k = p.t / p.life;
        const s = project({ x: a.x, y: (a.y || 0) + p.height + p.rise * k, z: a.z }, w, h);
        let o = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        if (p.older) o *= POP.dim;
        if (p.fadeAt != null) o *= POP.gone * Math.max(0, 1 - (p.t - p.fadeAt) / POP.fade);
        p.n.style.opacity = String(Math.max(0, o));
        p.n.style.visibility = s.visible ? 'visible' : 'hidden';
        let x = s.x + p.jitter;
        let y = s.y;
        if (s.visible) {
          p.w ??= p.n.offsetWidth || 0;
          p.h ??= p.n.offsetHeight || 0;
          // whole on the screen: a person at the edge of the view still has readable words
          if (p.w && w > p.w + 16) x = Math.max(p.w / 2 + 8, Math.min(w - p.w / 2 - 8, x));
          const hits = (r) => x - p.w / 2 < r.right + 4 && x + p.w / 2 > r.left - 4 && y - p.h < r.bottom + 4 && y > r.top - 4;
          for (let pass = 0; pass < 3; pass++) {
            let moved = false;
            for (const r of [...(clear || []), ...placed]) {
              if (!hits(r)) continue;
              moved = true;
              if (!r.panel) {
                // from a line in the upper half: below it; in the lower half: above it
                y = (r.top + r.bottom) / 2 > h / 2 ? r.top - 6 : r.bottom + 6 + p.h;
                continue;
              }
              // a side panel: the shortest way out from under it that stays on the screen
              const ways = [
                { x: r.left - 6 - p.w / 2, y },
                { x: r.right + 6 + p.w / 2, y },
                { x, y: r.top - 6 },
                { x, y: r.bottom + 6 + p.h },
              ].filter((c) => c.x - p.w / 2 >= 4 && c.x + p.w / 2 <= w - 4 && c.y - p.h >= 4 && c.y <= h - 4);
              const best = ways.sort((u, v) => Math.hypot(u.x - x, u.y - y) - Math.hypot(v.x - x, v.y - y))[0];
              if (best) ({ x, y } = best);
            }
            if (!moved) break;
          }
          if (p.fadeAt == null) placed.push({ left: x - p.w / 2, right: x + p.w / 2, top: y - p.h, bottom: y });
        }
        p.n.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    },
    reset() {
      resetting = true;
      try {
        while (stack.length) stack[stack.length - 1].close('reset');
      } finally {
        resetting = false;
      }
      for (const p of pops) p.n.remove();
      pops.length = 0;
      for (const s of Object.values(slots)) {
        s.innerHTML = '';
        s.className = `tw-slot tw-slot-${s.dataset.slot}`;
      }
      hud.letterbox(false);
      lastPrompt = '';
      clearTimeout(bannerTimer);
    },
  };
  return hud;
}
