// The words on the screen.
import { GIFTS, landOf, needXp, POWER_IDS, POWERS, RANK_AT, SLOT_AT, SLOT_KEYS } from './data.js';
import { rank, slotCount } from './life.js';
const $ = (s) => document.querySelector(s);
const touch = () => document.body.classList.contains('touch');

export function createUi(on) {
  const scr = $('#screen');
  let callT = 0;
  let arms = [];
  function show(cls, html, calm = 0) {
    const keep = scr.querySelector('.panel')?.scrollTop || 0;
    const same = scr.dataset.name === cls;
    scr.dataset.name = cls;
    scr.className = `on ${cls}`;
    scr.innerHTML = html;
    if (same && scr.querySelector('.panel')) scr.querySelector('.panel').scrollTop = keep;
    // (a screen that comes up in a fight must not take the click of the fight)
    const at = performance.now();
    scr.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => performance.now() - at >= calm && on(b.dataset.do, b.dataset.arg)));
  }
  const set = (el, t) => el.textContent !== t && (el.textContent = t);
  const ui = {
    close() {
      scr.className = '';
      scr.dataset.name = scr.innerHTML = '';
    },
    start(sim) {
      $('#hud').hidden = false;
      $('#news').innerHTML = '';
      $('#land').textContent = `${sim.land.name} (land ${sim.land.n})`;
      ui.arms(sim.life);
    },
    hide: () => ($('#hud').hidden = true),
    arms(life) {
      const n = slotCount(life);
      const card = (id, key, name, small, color, cls = '') => `<div class="arm ${cls}" data-id="${id}" style="${color ? `--c:${color}` : ''}"><kbd>${key}</kbd><b>${name}</b><small>${small}</small><div class="cd"></div></div>`;
      $('#arms').innerHTML = card('bite', 'Click', 'Devour', 'bite, and eat the weak', '#d8b4ff') + card('roll', 'Space', 'Roll', 'nothing can hit you', '') + SLOT_AT.map((l, i) => {
        const id = life.slots[i];
        return id ? card(`p${i}`, SLOT_KEYS[i], POWERS[id].name, `rank ${rank(life, id)}`, POWERS[id].color) : i < n ? card(`p${i}`, SLOT_KEYS[i], 'Empty', 'eat someone', '', 'shut') : i === n ? card(`p${i}`, SLOT_KEYS[i], `Level ${l}`, 'a new slot', '', 'shut') : '';
      }).join('');
      arms = [...document.querySelectorAll('.arm')].map((el) => ({ el, id: el.dataset.id, cd: el.querySelector('.cd') }));
    },
    shake(i) {
      const a = arms.find((x) => x.id === `p${i}`)?.el;
      a?.classList.remove('no');
      void a?.offsetWidth;
      a?.classList.add('no');
    },
    tick(sim, cool) {
      const u = sim.you;
      const { life } = sim;
      $('#life i').style.transform = `scaleX(${Math.max(0, u.hp / u.maxHp)})`;
      set($('#life span'), `${Math.max(0, Math.ceil(u.hp))} / ${u.maxHp}`);
      $('#xp i').style.transform = `scaleX(${life.xp / needXp(life.lvl)})`;
      set($('#lvl'), `Level ${life.lvl}`);
      const nextSlot = SLOT_AT.find((l) => l > life.lvl);
      set($('#next'), nextSlot ? `a new slot at level ${nextSlot}` : 'all five slots are yours');
      const r = sim.ruler;
      set($('#aim'), sim.portal ? 'The gate is open: walk into it' : !r.alive ? `Devour what is left of ${r.name}` : life.lvl < r.lvl - 2 ? `Eat and grow. Then eat ${r.name} (level ${r.lvl})` : `Eat the ruler: ${r.name} (level ${r.lvl})`);
      const fight = r.alive && r.state !== 'idle' && Math.hypot(r.x - u.x, r.z - u.z) < 26;
      $('#boss').hidden = !fight;
      if (fight) {
        set($('#boss b'), r.name);
        $('#boss i').style.transform = `scaleX(${r.hp / r.maxHp})`;
      }
      for (const a of arms) {
        const k = a.id === 'roll' ? u.rollCd : a.id === 'bite' ? 0 : cool(Number(a.id[1]));
        a.cd.style.transform = `scaleY(${k})`;
      }
      const em = $('#bellybtn em');
      em.hidden = !life.owed;
      set(em, String(life.owed));
      $('#pads').classList.toggle('ping', life.owed > 0);
    },
    call(t, kind = '', time = 1.8) {
      const c = $('#call');
      c.textContent = t;
      c.className = `on ${kind}`;
      clearTimeout(callT);
      callT = setTimeout(() => (c.className = kind), time * 1000);
    },
    hint(h) {
      if (h) $('#hint').innerHTML = h;
      $('#hint').classList.toggle('on', !!h);
    },
    news(t, color) {
      const p = document.createElement('p');
      p.textContent = t;
      if (color) p.style.setProperty('--c', color);
      $('#news').append(p);
      while ($('#news').children.length > 4) $('#news').firstChild.remove();
      setTimeout(() => p.remove(), 8000);
    },
    hurt: (v) => ($('#hurt').style.opacity = v),

    // ---- screens ----
    title(life) {
      ui.hide();
      show('title', `<div><h1>Devour</h1><p>You have no power. You only have a mouth. Whoever you eat gives you what they could do.</p>
      <div class="row">${life ? `<button class="go" data-do="go">Go on: level ${life.lvl}</button><button data-do="new">Start again</button>` : '<button class="go" data-do="new">I am hungry</button>'}<button data-do="settings">Settings</button></div></div>`);
    },
    sure: (life) => show('shade', `<div class="panel" style="width:min(34rem,96vw);height:auto"><h2>Start again?</h2><p style="margin:.8rem 0 1.2rem;font-size:1.15rem">Your creature of level ${life.lvl}, with ${Object.keys(life.belly).length} powers in its belly, will be gone.</p><div class="row"><button class="go" data-do="title">Keep it</button><button data-do="really">Start again from nothing</button></div></div>`),
    belly(life, pick, gifts) {
      const n = slotCount(life);
      const have = POWER_IDS.filter((id) => life.belly[id]).sort((a, b) => life.belly[b] - life.belly[a]);
      const more = (id) => {
        const r = rank(life, id);
        return r >= 5 ? 'as strong as it gets' : `${RANK_AT[r] - life.belly[id]} more for rank ${r + 1}`;
      };
      show('shade', `<div class="panel"><h2>Your belly</h2>
      ${gifts ? `<h3>You grew${life.owed > 1 ? ` (${life.owed} gifts wait)` : ''}. Take one: <small>you keep it for ever</small></h3><div class="cards">${gifts.map((g) => `<button class="card" data-do="gift" data-arg="${g}"><b>${GIFTS[g].name}</b>${GIFTS[g].text}${life.gifts[g] ? ` (you have ${life.gifts[g]})` : ''}</button>`).join('')}</div>` : ''}
      <h3>Your slots <small>choose a slot, then a power below</small></h3>
      <div class="slots">${SLOT_AT.map((l, i) => {
        const id = life.slots[i];
        return `<button class="slot ${i === pick ? 'on' : ''}" data-do="slot" data-arg="${i}" ${i >= n ? 'disabled' : ''} style="${id ? `--c:${POWERS[id].color}` : ''}"><kbd>${SLOT_KEYS[i]}</kbd><b>${id ? POWERS[id].name : i < n ? 'Empty' : `Level ${l}`}</b></button>`;
      }).join('')}</div>
      <h3>Powers you have eaten: ${have.length} of ${POWER_IDS.length} <small>eat the same kind again and its power grows</small></h3>
      <div class="belly">${have.map((id) => `<button class="pw ${life.slots.includes(id) ? 'in' : ''}" data-do="equip" data-arg="${id}" style="--c:${POWERS[id].color}"><b>${POWERS[id].name}</b>${POWERS[id].text}<small><em>${'●'.repeat(rank(life, id))}${'○'.repeat(5 - rank(life, id))}</em> ${more(id)}</small></button>`).join('') || '<p>Nothing yet. Go and eat someone.</p>'}</div>
      ${life.open > 1 ? `<h3>Lands <small>go back to any land whose ruler you ate</small></h3><div class="row">${Array.from({ length: Math.min(12, life.open) }, (_, k) => k + 1 + Math.max(0, life.open - 12)).map((k) => `<button data-do="land" data-arg="${k}" ${k === life.land ? 'disabled' : ''}>${k}. ${landOf(k).name}${k === life.land ? ' (here)' : ''}</button>`).join('')}</div>` : ''}
      <div class="foot row"><button class="go" data-do="back">Back to the hunt</button></div></div>`, 250);
    },
    dead({ by, life }) {
      show('shade', `<div class="panel" style="width:min(36rem,96vw);height:auto"><h2>You were beaten</h2><p style="margin:.8rem 0 1.2rem;font-size:1.2rem">${by ? `${by.name || `A ${by.k.name.toLowerCase()}`} of level ${by.lvl} brought you down.` : ''} You are level ${life.lvl}. You keep your level and everything in your belly.</p><div class="row"><button class="go" data-do="again">Wake up</button><button data-do="title">To the title</button></div></div>`, 600);
    },
    pause(s, inLand) {
      const keys = touch()
        ? [['Left thumb', 'walk'], ['Right thumb', 'look around'], ['Devour', 'bite; eats the weak and the dead'], ['Roll', 'nothing can hit you while you roll'], ['Round buttons', 'the powers in your slots'], ['Belly', 'gifts, slots and everything you ate']]
        : [['W A S D', 'walk'], ['Mouse', 'look and aim'], ['Left click or E', 'bite; eats the weak and the dead'], ['Space', 'roll: nothing can hit you'], ['Q R F C V', 'the powers in your slots'], ['G', 'your belly: gifts and slots'], ['T, X', 'lock on one, or the next one'], ['Wheel', 'camera nearer or further']];
      show('shade', `<div class="panel"><h2>${inLand ? 'Paused' : 'Settings'}</h2><div class="two"><section>
      ${[['music', 'Music', 0, 1], ['effects', 'Sounds', 0, 1], ['mouse', 'Turning speed', 0.3, 2.5], ['shake', 'Screen shake', 0, 1]].map(([k, t, a, b]) => `<label>${t}<input data-k="${k}" type="range" min="${a}" max="${b}" step=".05" value="${s[k]}"></label>`).join('')}
      <label>Picture<select>${[['auto', 'By itself'], ['best', 'Most beautiful'], ['good', 'In between'], ['phone', 'Fastest']].map(([v, t]) => `<option value="${v}"${s.picture === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></section>
      <section class="how">${keys.map(([k, t]) => `<b>${k}</b><span>${t}</span>`).join('')}</section></div>
      <div class="foot row"><button class="go" data-do="back">${inLand ? 'Back to the hunt' : 'Back'}</button>${inLand ? '<button data-do="title">To the title (your creature is kept)</button>' : ''}</div></div>`, 200);
      scr.querySelectorAll('[data-k]').forEach((i) => i.addEventListener('input', () => on('set', { [i.dataset.k]: Number(i.value) })));
      scr.querySelector('select').addEventListener('change', (e) => on('set', { picture: e.target.value }));
    },
  };
  return ui;
}
