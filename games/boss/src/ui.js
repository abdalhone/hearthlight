// The words on the screen: the bars in the hall and the few screens around it.
import { ATTACKS, ATTACK_IDS, stageOf } from './data.js';
import { afterForget } from './run.js';
import { countOf, ITEM_IDS, ITEMS, priceOf } from './dungeon.js';
import { habitLine } from './knowledge.js';
import { DEEDS } from './save.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const pc = (v) => `${Math.round(v * 100)}%`;
const NAME = { ...Object.fromEntries(ATTACK_IDS.map((a) => [a, ATTACKS[a].name])), fake: 'Your fakes', trap: 'Your spikes' };
const THING = { sweep: 'your sweep', slam: 'your slam', leap: 'your leap', breath: 'your cold fire', hands: 'the bone hands', fake: 'your fakes', trap: 'your spikes' };
export const listTaught = (t) => {
  const l = Object.entries(t).filter(([, v]) => v > 0.02).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => THING[k]);
  return l.join(' and ') || 'nothing new';
};

export function createUi(on) {
  const scr = $('#screen');
  let callT = 0;
  let cards = null;
  function show(cls, html) {
    scr.className = `on ${cls}`;
    scr.innerHTML = html;
    // (a screen that comes up in the middle of a fight must not take the click or key of the fight)
    const at = performance.now();
    const calm = cls === 'title' || cls === 'shop' || scr.querySelector('[data-do=back]') ? 0 : 700;
    scr.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => performance.now() - at >= calm && on(b.dataset.do, b.dataset.arg)));
    const first = scr.querySelector('[data-first]');
    setTimeout(() => first?.isConnected && first.focus({ preventScroll: true }), calm);
  }
  const ui = {
    get open() {
      return scr.classList.contains('on');
    },
    close() {
      scr.className = '';
      scr.innerHTML = '';
    },
    // ---- in the hall ----
    power(p) {
      $('#power').innerHTML = p ? `<b>You: ${p.name}</b><span>${p.text}</span>` : '';
    },
    noFull: () => ($('#nofull').textContent = 'This window cannot fill the screen. Open the page in your browser for that.'),
    startNight(run, sim, twists) {
      ui.power(null);
      const t = twists[sim.twist];
      $('#tonight').innerHTML = sim.twist === 'quiet' ? '' : `<b>${t.name}</b><span>${t.text}</span>`;
      $('#hud').hidden = false;
      $('#night').textContent = `Night ${run.night}`;
      $('#aim').textContent = 'Let nobody leave alive';
      $('#news').innerHTML = '';
      const ids = run.owned;
      cards = Object.fromEntries(ids.map((id) => [id, null]));
      $('#arms').innerHTML = ids.map((id) => `<div class="arm" data-id="${id}"><header><b>${ATTACKS[id].name}</b><span>${ATTACKS[id].key}</span></header><div class="bar"><i></i></div><small></small><div class="cd"></div></div>`).join('');
      for (const id of ids) {
        const el = $(`.arm[data-id="${id}"]`);
        cards[id] = { el, bar: el.querySelector('.bar i'), word: el.querySelector('small'), cd: el.querySelector('.cd'), box: el.querySelector('.bar') };
      }
      ui.tick(sim);
    },
    tick(sim) {
      const b = sim.boss;
      const k = b.hp / b.maxHp;
      $('#life i').style.transform = `scaleX(${k})`;
      $('#life u').style.transform = `scaleX(${k})`;
      $('#life span').textContent = `${Math.ceil(b.hp)} / ${b.maxHp}`;
      let here = 0;
      for (const h of sim.heroes) if (h.alive && !h.out) here++;
      $('#left').textContent = here || sim.waiting.length ? `${here} in the hall${sim.waiting.length ? `, ${sim.waiting.length} at the door` : ''}` : 'The hall is quiet';
      const gold = sim.run.free ? 'Endless gold' : `${sim.run.gold + sim.stats.gold} gold`;
      if ($('#gold').textContent !== gold) $('#gold').textContent = gold;
      for (const id in cards) {
        const c = cards[id];
        const v = sim.town[id];
        c.bar.style.transform = `scaleX(${v})`;
        const w = `${pc(v)}: ${stageOf(v)}`;
        if (c.said !== w) c.word.textContent = c.said = w;
        c.box.classList.toggle('hot', v >= 0.6);
        c.cd.style.transform = `scaleX(${b.cds[id] ? b.cds[id] / Math.max(0.01, sim.atk[id].cd) : 0})`;
        c.el.classList.toggle('now', b.act?.id === id);
      }
    },
    locked(h) {
      $('#lockon').classList.toggle('on', !!h);
      $('#lockon em').textContent = h ? `Locked on ${h.name}` : 'Lock on';
    },
    hideHud: () => ($('#hud').hidden = true),
    call(text, kind = '', time = 1.6) {
      const c = $('#call');
      c.textContent = text;
      c.className = `on ${kind}`;
      clearTimeout(callT);
      callT = setTimeout(() => (c.className = kind), time * 1000);
    },
    hint(html) {
      const h = $('#hint');
      if (html) h.innerHTML = html;
      h.classList.toggle('on', !!html);
    },
    news(text, kind) {
      const n = $('#news');
      const p = document.createElement('p');
      p.className = kind;
      p.textContent = text;
      n.append(p);
      while (n.children.length > 4) n.firstChild.remove();
      setTimeout(() => p.remove(), 7000);
    },
    hurt: (v) => ($('#hurt').style.opacity = v),

    // ---- the build screen: the hall from above, the shop below ----
    build(run, shop, twist) {
      const lit = document.activeElement?.dataset?.arg;
      show('shop', `<header><h2>Your dungeon</h2><p>Night ${run.night} comes next. ${twist ? `<b>${twist.name}</b>: ${twist.text}.` : 'Make it hard for them to leave.'}</p><b class="coin">${run.free ? 'Endless gold' : `${run.gold} gold`}</b><button data-do="settings">Settings</button><button class="go" data-do="open">Open the doors</button></header>
      <p id="say" role="status"></p>
      ${shop.move ? `<div class="held"><b>${ITEMS[shop.k].name}</b><button data-do="sell">${run.free || !shop.move.paid ? 'Take it away' : `Sell for ${shop.move.paid} gold`}</button><button data-do="putback">Leave it where it was</button>${shop.k === 'wall' ? '<button data-do="turn">Turn</button>' : ''}</div>` : shop.k === 'wall' ? '<div class="held"><button data-do="turn">Turn the wall</button></div>' : ''}
      <div class="wares">${ITEM_IDS.map((k) => `<button data-do="item" data-arg="${k}" class="${shop.k === k && !shop.move ? 'sel' : ''} ${run.gold < priceOf(run, k) ? 'poor' : ''}" aria-pressed="${shop.k === k && !shop.move}"><b>${ITEMS[k].name}</b><i>${run.free ? 'free' : `${priceOf(run, k)} gold`}</i><span>${ITEMS[k].text}</span>${countOf(run, k) ? `<em>You have ${countOf(run, k)}</em>` : ''}</button>`).join('')}</div>`);
      if (lit) scr.querySelector(`[data-arg="${lit}"]`)?.focus({ preventScroll: true });
    },
    buildSay(t, bad) {
      const s = $('#say');
      if (!s) return;
      s.textContent = t || document.body.classList.contains('touch') ? 'Pick something, then tap the floor. Tap a thing to move or sell it.' : 'Pick something below, then click on the floor. Click a thing that stands there to move or sell it.';
      s.className = bad ? 'bad' : '';
    },

    // ---- screens ----
    title({ run, free, best, got }) {
      ui.hideHud();
      show('title', `<div><h1>You are<br>the boss</h1><p>Heroes come for you, night after night. Kill them, take their gold, build your dungeon. Whoever gets away tells the others how you fight.</p>
      <div class="row">${run ? `<button class="go" data-do="continue" data-first>Go on: night ${run.night}</button><button data-do="new">Start again at night 1</button>` : '<button class="go" data-do="new" data-first>Rise</button>'}<button data-do="settings">Settings</button></div>
      <div class="row free">${free ? `<button data-do="continue" data-arg="free">Endless gold: night ${free.night}</button><button data-do="new" data-arg="free">Endless gold from night 1</button>` : '<button data-do="new" data-arg="free">Play with endless gold</button>'}</div>
      <p class="rec">${best.nights ? `Your record: ${best.nights} ${best.nights === 1 ? 'night' : 'nights'}, ${best.kills} heroes. ` : ''}${got.length ? `Deeds: ${got.length} of ${DEEDS.length}.` : ''}</p></div>`);
    },
    between({ run, res, cards: offer, deeds }) {
      const { before, after, fates, stats } = res;
      const out = fates.filter((f) => f.fate === 'escaped');
      const topics = [...run.owned, ...(after.fake > 0.01 ? ['fake'] : []), ...(run.things.some((t) => t.k === 'spikes') ? ['trap'] : [])];
      const word = (t) => (t === 'fake' ? (after.fake > 0.5 ? 'many wait until the blow really comes' : 'some wait until the blow really comes') : t === 'trap' ? (after.trap > 0.35 ? 'they walk around the plates' : 'they still step on them') : stageOf(after[t]));
      const habit = habitLine(run.habits, (a) => ATTACKS[a].name.toLowerCase());
      const told = out.slice(0, 4).map((f) => `<li class="bad"><b>${esc(f.name)}</b> the ${f.kind} got away, and told them about ${listTaught(f.taught)}.</li>`);
      if (out.length > 4) told.push(`<li class="bad">${out.length - 4} more got away.</li>`);
      if (!out.length) told.push('<li>Nobody got away. They only heard the screams, so they learned very little.</li>');
      if (habit) told.push(`<li>They noticed: “${habit[0].toUpperCase()}${habit.slice(1)}”</li>`);
      deeds.forEach((d) => told.push(`<li><b>Deed done: ${d[1]}</b></li>`));
      show('shade', `<div class="panel"><h2>Night ${run.night - 1} is over</h2><p class="lead">You killed ${stats.kills} of ${stats.size}. ${stats.fooled ? `Your fakes fooled them ${stats.fooled} ${stats.fooled === 1 ? 'time' : 'times'}. ` : ''}${stats.dodged ? `They saw it coming ${stats.dodged} ${stats.dodged === 1 ? 'time' : 'times'}. ` : ''}<b class="coin">+${stats.gold} gold${stats.bonus ? `, and ${stats.bonus} more because nobody got away` : ''}</b></p>
      <div class="two"><section><h3>What they know about you</h3>${topics.map((t) => `<div class="kn"><b>${NAME[t]}</b><div class="bar ${after[t] >= 0.6 ? 'hot' : ''}">${after[t] > before[t] ? `<em style="transform:scaleX(${after[t]})"></em>` : ''}<i style="position:relative;transform:scaleX(${Math.min(before[t], after[t])})"></i></div><span>${pc(after[t])}</span><small>${word(t)}${after[t] - before[t] > 0.01 ? ` (+${Math.round((after[t] - before[t]) * 100)} tonight)` : before[t] - after[t] > 0.01 ? ' (not seen tonight, so they forget)' : ''}</small></div>`).join('')}</section>
      <section><h3>Who told them</h3><ul class="told">${told.join('')}</ul></section></div>
      <h3 style="margin-top:.8rem">Change before they come back. Pick one:</h3>
      <div class="cards">${offer.map((c, i) => `<button class="card" data-do="card" data-arg="${c.id}" ${i ? '' : 'data-first'}><span>${c.tag}</span><b>${c.title}</b>${document.body.classList.contains('touch') ? c.text.replace(/ Key: \w+\./, '') : c.text}${c.forget ? `<em>${(run.mods[c.forget]?.changed || 0) > 1 ? 'They have seen it change before' : 'They forget much of it'}: ${pc(run.town[c.forget])} becomes ${pc(afterForget(run, c.forget))}</em>` : ''}</button>`).join('')}</div></div>`);
    },
    fell({ run, res, best, record, got, fresh }) {
      ui.hideHud();
      const k = res.killer;
      const knew = k ? Object.entries(k.know).filter(([t, v]) => v >= 0.3 && (run.owned.includes(t) || t === 'fake')).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([t, v]) => `${THING[t]} (${pc(v)})`) : [];
      const nights = run.night - 1;
      show('shade', `<div class="panel"><h2>You fell on night ${run.night}</h2>
      <p class="lead">${k ? `The last blow came from <b>${esc(k.name)}</b> the ${k.kind}, who ${knew.length ? `knew ${knew.join(', ')}` : 'hardly knew anything about you. They were simply too many around you'}.` : 'You let go of the crown.'}</p>
      <div class="big"><div><b>${nights}</b>${nights === 1 ? 'night' : 'nights'} survived</div><div><b>${run.kills}</b>heroes killed</div><div><b>${run.escaped}</b>got away and talked</div><div><b>${best.nights}</b>${record ? 'a new record!' : 'nights is your record'}</div></div>
      <h3>Deeds: ${got.length} of ${DEEDS.length}</h3><div class="deeds">${DEEDS.map((d) => `<div class="${got.includes(d[0]) ? 'got' : ''}"><b>${d[1]}${fresh.includes(d[0]) ? ' (new)' : ''}</b>${d[2]}</div>`).join('')}</div>
      <div class="row"><button class="go" data-do="new" data-arg="${run.free ? 'free' : ''}" data-first>Rise again</button><button data-do="title">To the title</button></div></div>`);
    },
    pause({ s, inNight, deeds }) {
      show('shade', `<div class="panel" style="width:min(64rem,95vw)"><h2>${inNight ? 'Paused' : 'Settings'}</h2><div class="two" style="margin-top:1rem"><section>
      <label>Music<input id="s-music" type="range" min="0" max="1" step=".05" value="${s.music}"></label>
      <label>Sounds<input id="s-effects" type="range" min="0" max="1" step=".05" value="${s.effects}"></label>
      <label>Turning speed<input id="s-mouse" type="range" min=".3" max="2.5" step=".1" value="${s.mouse}"></label>
      <label>Screen shake<input id="s-shake" type="range" min="0" max="1" step=".1" value="${s.shake}"></label>
      <label>Picture<select id="s-picture">${[['auto', 'By itself'], ['best', 'Most beautiful'], ['good', 'In between'], ['fast', 'Fast'], ['phone', 'Fastest, for phones']].map(([v, t]) => `<option value="${v}"${s.picture === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Camera comes round<select id="s-swing"><option value="1"${s.swing ? ' selected' : ''}>When you walk sideways</option><option value=""${s.swing ? '' : ' selected'}>Never</option></select></label>
      <label>Weird powers<select id="s-weird"><option value="1"${s.weird ? ' selected' : ''}>On</option><option value=""${s.weird ? '' : ' selected'}>Off (from the next night)</option></select></label>
      <p class="mute">${document.body.classList.contains('touch') ? '' : 'M turns all sound off and on. '}Deeds: ${deeds} of ${DEEDS.length}.</p></section>
      ${document.body.classList.contains('touch') ? `<section class="how"><kbd>Left thumb</kbd><span>walk</span><kbd>Right thumb</kbd><span>look around</span><kbd>Attack buttons</kbd><span>tap to strike</span><kbd>Hold, let go early</kbd><span>a fake: those who know the attack jump for nothing, and your next blow is quicker</span><kbd>Lock, Next</kbd><span>stay on one hero, or take the next one</span></section>` : `<section class="how"><kbd>W A S D</kbd><span>walk</span><kbd>Mouse</kbd><span>look and aim</span><kbd>Q</kbd><span>sweep (or left click)</span><kbd>R</kbd><span>slam (or right click)</span><kbd>T</kbd><span>lock on a hero, and let go again</span><kbd>X</kbd><span>lock on the next hero</span><kbd>Wheel</kbd><span>camera nearer or further</span><kbd>Space</kbd><span>leap at the one you look at</span><kbd>F</kbd><span>cold fire, once you have it</span><kbd>E</kbd><span>bone hands, once you have them</span><kbd>Hold, let go early</kbd><span>a fake: those who know the attack jump for nothing, and your next blow is quicker</span></section>`}</div>
      <div class="row" style="margin-top:1.2rem"><button class="go" data-do="back" data-first>${inNight ? 'Back to the fight' : 'Back'}</button>${document.fullscreenEnabled ? '<button data-do="full">Full screen</button>' : ''}${inNight ? '<button data-do="quit">To the title (this night starts over)</button>' : ''}</div><p id="nofull"></p></div>`);
      $('#s-weird').addEventListener('change', (e) => on('set', { weird: !!e.target.value }));
      $('#s-swing').addEventListener('change', (e) => on('set', { swing: !!e.target.value }));
      $('#s-picture').addEventListener('change', (e) => on('set', { picture: e.target.value }));
      for (const k of ['music', 'effects', 'mouse', 'shake']) $(`#s-${k}`).addEventListener('input', (e) => on('set', { [k]: Number(e.target.value) }));
    },
  };
  return ui;
}
