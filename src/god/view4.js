// The god's screen, step 4 (DESIGN §46): hunts in the HUD (who goes against what, where they
// are), the raid warning (with "Speak to the raid": fix round 1, view9.js), a person's vessel and
// "Send against…" on their card, and the hunt card (a great one's card): its followers, what
// happened, Go in now, Call them back. Since fix round 1 there is no talk with the great ones and
// no soul to take (DESIGN §51.16, §51.22). Mixed into GodView (view.js). Every panel has its ✕; nothing uses alert or
// confirm; text goes in through textContent only.

import { h, button, setText, clear } from '../ui/dom.js';
import { BOSSES } from '../bosses/defs.js';
import { RAID_LANDS } from './raids.js';
import { shortName } from './names.js';
import { oddsWord, shownLevelOf } from './hunts.js';

const PHASE = {
  deciding: 'thinking it over',
  prepare: 'at home, taking down their gear',
  travel: 'on the road',
  edge: 'at the edge of its ground',
  fight: 'fighting it',
  home: 'coming home',
  done: 'over',
};
const OUTCOME = { won: 'won', lost: 'lost', refused: 'refused to go', truce: 'a bargain', called: 'called home', dead: 'all dead', lost_way: 'never found it', gone: 'over' };
const WHY_NOT = {
  no_gift: 'They carry none of your power.',
  not_follower: 'They do not follow you.',
  busy: 'They are already on a hunt.',
  taken: 'Someone is already hunting it.',
  asleep: 'They are asleep.',
  hurt: 'They are down.',
  recent: 'They said no to that, or lost to it, today.',
  truce: 'You made a bargain with it.',
  unknown: 'You do not know where it is yet.',
  beaten: 'It is dead.',
  child: 'A child. Never.',
  dead: 'They are dead.',
};

function bossName(id) {
  return BOSSES[id]?.name || id;
}
// Mid-sentence: "the Mother of Slimes", not "The Mother of Slimes" (tester, step 4).
function midName(id) {
  return String(bossName(id)).replace(/^The /, 'the ');
}

// The HUD's hunts: every hunt in hand (a soul waiting on your word first), then the last two
// that ended (tester, step 4: only the newest four showed, and a soul prompt was lost).
export function huntRows(H, now) {
  const live = H.list.filter((x) => !x.done).reverse().sort((a, b) => (b.soul?.open ? 1 : 0) - (a.soul?.open ? 1 : 0));
  const ended = H.list.filter((x) => x.done && now - (x.homeSince ?? x.t) < 120).slice(-2).reverse();
  return [...live, ...ended];
}

export const Step4View = {
  mountStep4() {
    this.huntList = h('div', { class: 'god-hunt-list' });
    this.huntBox = h('div', { class: 'god-hunts', hidden: true }, h('div', { class: 'god-label', text: 'Hunts' }), this.huntList);
    this.raidBox = h('div', { class: 'god-raid-box', hidden: true, role: 'status' });
    this.people.insertBefore(this.huntBox, this.people.firstChild);
    this.people.insertBefore(this.raidBox, this.people.firstChild);
    const again = () => {
      this.refreshStep4(true);
      if (this.card && (this.card.kind === 'boss' || this.card.kind === 'person') && !this.choose && !this.typingInCard()) this.renderCard();
    };
    for (const ev of ['god_call', 'god_hunt', 'god_hunt_dead', 'god_vessel', 'god_raid_warn', 'god_raid_over', 'god_raid_took', 'god_raid_side', 'god_raid_chat']) this.game.bus.on(ev, again);
    this.game.bus.on('god_raid', () => this.refreshStep4(true));
    this.refreshStep4(true);
  },

  step4Key() {
    const H = this.god.hunts;
    const R = this.god.raids;
    const G = R.great;
    return `${H.list.map((x) => `${x.n}${x.phase}${x.soul?.open ? 'S' : ''}${x.fled.length}${x.dead.length}`).join(',')}|${G ? `${G.land}${G.phase}${G.raiders.filter((c) => !c.dead && !c.removed).length}` : ''}`;
  },

  refreshStep4(force = false) {
    if (!this.huntBox) return;
    const key = this.step4Key();
    if (!force && key === this._s4Key) return;
    this._s4Key = key;
    const H = this.god.hunts;
    const list = huntRows(H, this.game.clock?.t ?? 0);
    this.huntBox.hidden = !list.length;
    clear(this.huntList);
    for (const hu of list) {
      const lead = this.game.entities.get(hu.leader);
      const row = h('div', { class: `god-hunt-row${hu.soul?.open ? ' soul' : ''}` });
      const look = button('', { cls: 'god-prayer god-hunt-look', title: 'Open the hunt', onClick: () => this.openBoss(hu.boss) });
      look.append(h('b', { text: `${lead ? shortName(lead) : hu.leader}${hu.members.length > 1 ? ` +${hu.members.length - 1}` : ''} → ${midName(hu.boss)}` }), h('small', { text: ` · ${hu.done ? OUTCOME[hu.outcome] || 'over' : PHASE[hu.phase] || hu.phase}` }));
      row.append(look);
      this.huntList.append(row);
    }
    // A great raid: its warning, then the fight.
    const G = this.god.raids.great;
    if (G && G.phase !== 'over') {
      const L = RAID_LANDS[G.land];
      const n = G.raiders.filter((c) => !c.dead && !c.removed).length;
      clear(this.raidBox);
      this.raidBox.hidden = false;
      this.raidBox.append(h('b', { text: G.phase === 'warned' ? 'A raid is coming' : 'A raid' }), h('span', { text: G.phase === 'warned' ? `${L.name}, ${G.n} of them` : `${L.name}: ${n} left${G.taken ? ' (they took what they came for)' : ''}` }), button('Look', { cls: 'god-btn god-raid-look', title: 'Look at the raid', onClick: () => {
        const c = G.raiders.find((x) => !x.dead && !x.removed);
        const at = c || G.prize || G.from || null;
        if (c) this.god.cam.setFollow(c);
        else if (at) {
          this.god.cam.follow = null;
          this.god.cam.centerOn(at.x, at.y);
        } else {
          const sq = this.game.locations?.get?.('town_square')?.center;
          if (sq) this.god.cam.centerOn(sq.x, sq.y);
        }
      } }), button('Speak to the raid', { cls: 'god-btn god-raid-chat-open', title: 'A group chat with everyone in the raid', onClick: () => this.openRaidChat() }));
    } else this.raidBox.hidden = true;
  },

  openBoss(id) {
    if (!BOSSES[id]) return;
    this.choose = null;
    this.cancelTarget?.();
    this.card = { kind: 'boss', id };
    this.renderCard();
    const b = this.game.bosses?.get?.(id);
    const hu = this.god.hunts.active().find((x) => x.boss === id);
    const lead = hu && this.game.entities.get(hu.leader);
    if (lead && !lead.dead) this.god.cam.setFollow(lead);
    else if (b && !b.removed) {
      this.god.cam.follow = null;
      this.god.cam.centerOn(b.x, b.y);
    }
  },

  // A person's card: their vessel, and sending them against a great one.
  personStep4(el, e) {
    const H = this.god.hunts;
    if (!this.god.faith.can(e)) return;
    const v = H.vesselOf(e.id);
    if (v.kills || this.god.giftOf(e)) {
      const fill = h('div', { class: 'god-vessel-fill' });
      fill.style.width = `${v.vessel}%`;
            el.append(h('div', { class: 'god-vessel', title: 'How much of you they could hold. Each great one they help kill makes them a stronger vessel.' }, h('div', { class: 'god-label', text: `Vessel · ${v.vessel}%` }), h('div', { class: 'god-faith-track god-vessel-track' }, fill), h('small', { class: 'god-faith-num', text: v.kills ? `${v.kills} of 8 great ones: ${v.list.map(midName).join(', ')}` : 'No great one yet.' })));
    }
    if (e.dead) return;
    const hu = H.huntOf(e);
    if (hu) {
      el.append(h('div', { class: 'god-actions' }, button(`The hunt: ${midName(hu.boss)}`, { cls: 'god-btn god-open-hunt', onClick: () => this.openBoss(hu.boss) })));
      return;
    }
    if (!this.god.giftOf(e)) return;
    const known = H.known();
    if (!known.length) return;
    const row = h('div', { class: 'god-shares god-send-row' });
    for (const id of known) {
      const r = H.canSend(e, id);
      // Fix round 2 (§55.4): the level on the same scale as a person's, and the odds they feel alone.
      const lv = H.shownLevel(id);
      const lvGift = shownLevelOf(id).gift === 'fire' ? 'fire' : 'lightning';
      const o = H.soloOdds(e, id);
      const word = oddsWord(o.odds);
      const b = button(`${bossName(id)} · level ${lv} · ${word}`, { cls: `god-share god-send god-odds-${word.replace(/ /g, '-')}`, disabled: !r.ok, title: r.ok ? `Urge them against ${midName(id)} (level ${lv}: even for one person of level ${lv} with 100% ${lvGift}, its weak point, and your healing). Alone, ${shortName(e)} feels it is ${word}${o.heal.counts ? ', counting on your healing' : o.heal.why === 'trust' ? ' (they do not trust your healing yet)' : ''}${o.wound < 0.99 ? `; it is wounded (${Math.round(o.wound * 100)}%)` : ''}. They choose whether to go, and ask friends if they will not go alone.` : WHY_NOT[r.reason] || r.reason, onClick: () => {
        const s = H.send(e, id, 'card');
        if (!s.ok) this.game.ui?.toast?.(WHY_NOT[s.reason] || 'They cannot go.', 'warn');
        this.renderCard();
      } });
      b.dataset.boss = id;
      row.append(b);
    }
    el.append(h('div', { class: 'god-label', text: 'Send against…' }), row);
  },

  // A great one's card: what it is, the hunt on it, and speaking to it.
  bossCard(el, close) {
    const id = this.card.id;
    const def = BOSSES[id];
    const H = this.god.hunts;
    const B = this.game.bosses;
    const st = B?.status?.(id) || 'hidden';
    const b = B?.get?.(id);
    const lv = H.shownLevel(id);
    el.append(close, h('h2', { class: 'god-card-title', text: def.name }), h('p', { class: 'god-card-sub god-boss-sub', text: `${def.title} · a great one of level ${lv}` }), h('p', { class: 'god-card-note god-boss-level', text: `Level ${lv}: an even fight for one of your people of level ${lv} with 100% ${shownLevelOf(id).gift === 'fire' ? 'fire' : 'lightning'} (what its hide takes worst) and your healing touch. Other gifts may do far less against it; wounded, it is less.` }));
    const facts = h('dl', { class: 'god-facts' });
    const beaten = st === 'defeated';
    // Varek is a person: beaten, he yielded and walked off.
    const walked = beaten && !!def.yields && !this.game.flags?.varek_killed && !B?.data?.[id]?.soul;
    const hp = h('span', { text: b && !b.removed && !beaten ? `${Math.max(0, Math.round(b.hp))} / ${b.maxHp}` : '—' });
    facts.append(h('dt', { text: 'Now' }), h('dd', { text: walked ? 'Beaten: he yielded and walked off' : beaten ? 'Dead' : st === 'fighting' || b?.mode === 'fight' ? 'Fighting' : st === 'hidden' ? 'Out of sight' : 'Roaming its ground' }), h('dt', { text: 'Health' }), h('dd', {}, hp));
    const truce = H.truces[id];
    if (truce && truce.until >= (this.game.clock?.day ?? 1)) facts.append(h('dt', { text: 'Bargain' }), h('dd', { text: `${truce.kind === 'spare_village' ? 'leaves the village alone' : truce.kind === 'passage' ? 'passage' : 'a truce'} to day ${truce.until}` }));
    el.append(facts);
    const hu = H.list.filter((x) => x.boss === id).slice(-1)[0];
    const keyOf = () => `${hu ? `${hu.phase}${hu.soul?.open ? 'S' : ''}${hu.fled.length}${hu.dead.length}${hu.log.length}` : ''}|${B?.status?.(id)}`;
    this.cardLive = { hp: beaten ? null : hp, boss: b, key: keyOf, keyAt: keyOf() };
    if (hu) {
      const box = h('div', { class: 'god-hunt-card' });
      const who = h('div', { class: 'god-hunt-who' });
      for (const mid of hu.members) {
        const m = this.game.entities.get(mid);
        if (!m) continue;
        const tag = hu.dead.includes(mid) ? ' (dead)' : hu.fled.includes(mid) ? ' (fled)' : m.downed ? ' (down)' : '';
        who.append(button(`${shortName(m)}${tag}`, { cls: 'god-link', onClick: () => this.openPerson(m) }));
      }
      box.append(h('div', { class: 'god-label', text: `The hunt · ${hu.done ? OUTCOME[hu.outcome] || 'over' : PHASE[hu.phase] || hu.phase}` }), who);
      const log = h('div', { class: 'god-talk-lines god-hunt-log' });
      for (const l of hu.log.slice(-4)) log.append(h('p', { class: 'god-talk-line', text: l.text }));
      box.append(log);
      requestAnimationFrame(() => (log.scrollTop = log.scrollHeight)); // the newest in sight
      const acts = h('div', { class: 'god-actions' });
      const lead = this.game.entities.get(hu.leader);
      if (lead && !lead.dead) acts.append(button(this.god.cam.follow === lead ? 'Following' : 'Follow', { cls: `god-btn${this.god.cam.follow === lead ? ' on' : ''}`, key: 'F', onClick: () => {
        this.god.cam.setFollow(this.god.cam.follow === lead ? null : lead);
        this.renderCard();
      } }));
      if (hu.phase === 'edge') acts.append(button('Go in now', { cls: 'god-btn god-give god-go-in', onClick: () => this.god.hunts.go(hu.n) }));
      if (!hu.done && hu.phase !== 'home') acts.append(button('Call them back', { cls: 'god-btn btn-ghost god-call-back', onClick: () => this.god.hunts.callBack(hu.n) }));
      box.append(acts);
      el.append(box);
    } else if (st !== 'defeated') el.append(h('p', { class: 'god-card-note', text: 'Send a follower against it from their card ("Send against…"), or name it to them in words at the stones or in a dream.' }));
  },

};
