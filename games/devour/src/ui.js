// The words on the screen. Few, and only when they are needed.
import { ALTAR, altarCost, LANDS, landOf, needXp, POWERS, ROOMS, SCARS, SLOT_AT, SLOT_KEYS } from './data.js';
import { isGreat, rank, slotCount } from './run.js';
const $ = (s) => document.querySelector(s);
const touch = () => document.body.classList.contains('touch');
const pips = (n, of) => `<em>${'◆'.repeat(n)}<s>${'◆'.repeat(Math.max(0, of - n))}</s></em>`;
const minutes = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function createUi(on) {
  const scr = $('#screen');
  const timers = {};
  let arms = [];
  const lag = { you: 1, boss: 1 };
  function show(cls, html, calm = 0) {
    scr.className = `on ${cls}`;
    scr.innerHTML = html;
    // (a screen that comes up in a fight must not take the click of the fight)
    const at = performance.now();
    scr.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => performance.now() - at >= calm && on(b.dataset.do, b.dataset.arg)));
  }
  const set = (el, t) => el.textContent !== t && (el.textContent = t);
  const scale = (s, v) => ($(s).style.transform = `scaleX(${Math.max(0, Math.min(1, v))})`);
  const flash = (id, cls, secs) => {
    const el = $(id);
    el.className = `on ${cls || ''}`;
    clearTimeout(timers[id]);
    timers[id] = setTimeout(() => (el.className = cls || ''), secs * 1000);
  };
  const altar = (soul) => `<div class="altar"><h3>The altar <small>${soul.marrow} marrow. What you buy here stays for ever.</small></h3><div>${Object.entries(ALTAR).map(([id, a]) => {
    const n = soul.altar[id] || 0;
    const c = altarCost(id, n);
    return `<button data-do="buy" data-arg="${id}" ${n >= a.max || soul.marrow < c ? 'disabled' : ''}><b>${a.name}</b> ${a.text}<span>${n >= a.max ? 'full' : `${c} marrow`} ${pips(n, a.max)}</span></button>`;
  }).join('')}</div></div>`;
  const ui = {
    close: () => ((scr.className = ''), (scr.innerHTML = '')),
    start(sim) {
      $('#hud').hidden = false;
      for (const id of ['#card', '#call', '#got']) $(id).className = '';
      lag.boss = lag.you = 1;
      set($('#land'), `${sim.land.name}${sim.run.land > 2 ? `, ${Math.floor(sim.run.land / 3) + 1} times deeper` : ''}`);
      ui.arms(sim.run);
    },
    hide: () => ($('#hud').hidden = true),
    arms(run) {
      const n = slotCount(run);
      const card = (id, key, name, color, cls = '') => `<div class="arm ${cls}" data-id="${id}" style="${color ? `--c:${color}` : ''}"><div class="cd"></div><kbd>${key}</kbd><b>${name}</b></div>`;
      $('#arms').innerHTML = (touch() ? card('light', '', 'Strike') + card('heavy', '', 'Heavy') + card('roll', '', 'Roll') + card('eat', '', 'Devour', '#ff6a3a') + card('drink', '', 'Drink', '#ffb04a') : '') + SLOT_AT.map((l, i) => {
        const id = run.slots[i];
        return id ? card(`p${i}`, SLOT_KEYS[i], POWERS[id].name, POWERS[id].color) : i < n ? card(`p${i}`, SLOT_KEYS[i], touch() ? 'Empty' : 'devour someone', '', 'shut') : !touch() && i === n ? card(`p${i}`, SLOT_KEYS[i], `at level ${l}`, '', 'shut') : '';
      }).join('');
      arms = [...document.querySelectorAll('.arm')].map((el) => ({ el, id: el.dataset.id, cd: el.querySelector('.cd') }));
    },
    shake(i) {
      const a = arms.find((x) => x.id === `p${i}`)?.el;
      a?.classList.remove('no');
      void a?.offsetWidth;
      a?.classList.add('no');
    },
    tick(sim, cool, dt) {
      const u = sim.you;
      const { run } = sim;
      const ease = (k, v) => (lag[k] = v > lag[k] ? v : Math.max(v, lag[k] - dt * 0.35));
      $('#life').style.width = `${Math.min(30, 11 + u.maxHp * 0.075)}rem`;
      $('#stam').style.width = `${Math.min(26, 8 + u.maxSt * 0.075)}rem`;
      scale('#life i', u.hp / u.maxHp);
      scale('#life u', ease('you', u.hp / u.maxHp));
      scale('#stam i', u.st / u.maxSt);
      $('#stam').classList.toggle('out', u.st < 4);
      scale('#xp i', run.xp / needXp(run.lvl));
      const cups = `${'◆'.repeat(run.flasks)}${'◇'.repeat(Math.max(0, run.cups - run.flasks))}`;
      set($('#cups'), touch() ? cups : `G ${cups}`);
      set($('#lvl'), `Level ${run.lvl}`);
      const g = sim.great;
      set($('#aim'), sim.won ? (run.owed ? 'Choose your scar' : isGreat(run) ? 'Walk through the gate' : sim.gates.length > 1 ? 'Choose a gate' : 'Walk through the gate') : g ? (g.state === 'broken' ? `Devour ${g.k.name.split(',')[0]}` : `Kill ${g.k.name.split(',')[0]}`) : `Kill them all. ${ROOMS - run.room + 1 === 1 ? 'The great one is next' : `The great one waits ${ROOMS - run.room + 1} gates away`}`);
      const fight = g?.alive && g.state !== 'sleep' && !(sim.intro > 0);
      $('#boss').hidden = !fight;
      if (fight) {
        if (!$('#card p').textContent.startsWith('The ') && g.t > 0.3 && g.state !== 'broken') $('#card').className = '';
        set($('#boss b'), g.k.name);
        scale('#boss i', g.hp / g.maxHp);
        scale('#boss u', ease('boss', g.hp / g.maxHp));
        scale('#poise i', g.state === 'down' ? 1 : 1 - g.poise / g.maxPoise);
        $('#poise').classList.toggle('out', g.state === 'down');
      }
      const prey = !!sim.prey();
      for (const a of arms) {
        if (a.id[0] === 'p') a.cd.style.transform = `scaleY(${Math.max(0, cool(Number(a.id[1])))})`;
        if (a.id === 'eat') a.el.classList.toggle('now', prey);
        if (a.id === 'drink') a.el.classList.toggle('shut', !run.flasks);
      }
    },
    call(t, kind = '', time = 1.8) {
      $('#call').textContent = t;
      flash('#call', kind, time);
    },
    // the name of a great one, or of a land
    card(name, text, time = 3) {
      $('#card b').textContent = name;
      $('#card p').textContent = text;
      flash('#card', '', time);
    },
    got(html, color) {
      $('#got').innerHTML = html;
      $('#got').style.setProperty('--c', color);
      flash('#got', '', 5);
    },
    hint(h) {
      if (h) $('#hint').innerHTML = h;
      $('#hint').classList.toggle('on', !!h);
    },

    // ---- screens ----
    title(soul, run) {
      ui.hide();
      show('title', `<div><h1>Devour</h1><p>You have no power. Kill, devour, and take theirs.</p>
      <div class="row">${run ? `<button class="go" data-do="go">Go on</button><button data-do="new">New run</button>` : '<button class="go" data-do="new">Rise</button>'}<button data-do="settings">Settings</button></div>
      ${soul.deaths ? altar(soul) : ''}${soul.wins ? `<p class="small">You have devoured the First Hunger ${soul.wins === 1 ? 'once' : `${soul.wins} times`}.</p>` : ''}</div>`);
    },
    scars(run, offer) {
      show('pick', `<div><h2>Choose a scar</h2><p>It stays until you die${run.owed > 1 ? `. ${run.owed} to choose` : ''}.</p><div class="cards">${offer.map((id) => `<button class="card" data-do="scar" data-arg="${id}"><b>${SCARS[id].name}</b><span>${SCARS[id].text}</span><small>${run.scars[id] ? `you have ${run.scars[id]}` : ''}</small></button>`).join('')}</div></div>`, 350);
    },
    belly(run, pick) {
      const n = slotCount(run);
      const have = Object.keys(run.belly).sort((a, b) => run.belly[b] - run.belly[a]);
      const marks = Object.entries(run.scars);
      show('shade', `<div class="panel"><h2>Powers</h2>
      <h3>Choose a place, then a power for it</h3>
      <div class="slots">${SLOT_AT.map((l, i) => {
        const id = run.slots[i];
        return `<button class="slot ${i === pick ? 'on' : ''}" data-do="slot" data-arg="${i}" ${i >= n ? 'disabled' : ''} style="${id ? `--c:${POWERS[id].color}` : ''}">${touch() ? '' : `<kbd>${SLOT_KEYS[i]}</kbd>`}<b>${id ? POWERS[id].name : i < n ? 'Empty' : `Level ${l}`}</b></button>`;
      }).join('')}</div>
      <h3>Devoured <small>the same kind again makes its power stronger</small></h3>
      <div class="belly">${have.map((id) => `<button class="pw ${run.slots.includes(id) ? 'in' : ''}" data-do="equip" data-arg="${id}" style="--c:${POWERS[id].color}"><b>${POWERS[id].name}</b>${POWERS[id].text}${pips(rank(run, id), 5)}</button>`).join('') || '<p>Nothing yet.</p>'}</div>
      ${marks.length ? `<h3>Scars</h3><p class="marks">${marks.map(([id, k]) => `<b>${SCARS[id].name}${k > 1 ? ` ${k}` : ''}</b> ${SCARS[id].text}`).join('<br>')}</p>` : ''}
      <div class="foot row"><button class="go" data-do="back">Back</button></div></div>`, 200);
    },
    dead({ name, left, run, soul }) {
      show('dead', `<div><h1>Devoured</h1><p>${name} killed you${left ? ` with ${left}% of its life left` : ''}.</p>
      <p class="small">${landOf(run).name}, ${isGreat(run) ? 'before the great one' : `gate ${run.room}`}. Level ${run.lvl}, ${run.eaten} devoured, ${minutes(run.time)}. You keep ${run.marrow} marrow.</p>
      <div class="row mid"><button class="go" data-do="new">Rise again</button><button data-do="title">To the title</button></div>${altar(soul)}</div>`, 500);
    },
    pause(s, inRun) {
      const keys = touch()
        ? [['Left thumb', 'walk'], ['Right thumb', 'look'], ['Strike', 'three quick blows'], ['Heavy', 'hold it to charge, then let go'], ['Roll', 'roll; hold it to run'], ['Devour', 'eat those who kneel'], ['Drink', 'heal'], ['Powers', 'swap the powers you ate']]
        : [['W A S D', 'walk'], ['Mouse', 'look'], ['Left click', 'three quick blows'], ['Right click', 'heavy blow: hold to charge'], ['Space', 'roll; hold to run'], ['E', 'devour those who kneel'], ['G', 'drink and heal'], ['Q R F C V', 'powers you have eaten'], ['T, X', 'lock on one, or the next'], ['B', 'swap your powers'], ['Wheel', 'camera nearer or further']];
      show('shade', `<div class="panel"><h2>${inRun ? 'Paused' : 'Settings'}</h2><div class="two"><section>
      ${[['music', 'Music', 0, 1], ['effects', 'Sounds', 0, 1], ['mouse', 'Turning speed', 0.3, 2.5], ['shake', 'Screen shake', 0, 1]].map(([k, t, a, b]) => `<label>${t}<input data-k="${k}" type="range" min="${a}" max="${b}" step=".05" value="${s[k]}"></label>`).join('')}
      <label>Picture<select>${[['auto', 'By itself'], ['best', 'Most beautiful'], ['good', 'In between'], ['phone', 'Fastest']].map(([v, t]) => `<option value="${v}"${s.picture === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <p class="tip">Your stamina is the thin green bar: with none left you cannot strike or roll. A red glint means the blow falls now. Roll through it, not away from it.</p></section>
      <section class="how">${keys.map(([k, t]) => `<b>${k}</b><span>${t}</span>`).join('')}</section></div>
      <div class="foot row"><button class="go" data-do="back">${inRun ? 'Back to the fight' : 'Back'}</button>${inRun ? '<button data-do="title">To the title (this gate begins anew)</button>' : ''}</div></div>`, 200);
      scr.querySelectorAll('[data-k]').forEach((i) => i.addEventListener('input', () => on('set', { [i.dataset.k]: Number(i.value) })));
      scr.querySelector('select').addEventListener('change', (e) => on('set', { picture: e.target.value }));
    },
  };
  void LANDS;
  return ui;
}
