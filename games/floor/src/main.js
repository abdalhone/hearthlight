// The page: draws the game, shows its panels, takes the keys. The rules are in game.js.
import { Game, DAYS_NEEDED, PHASE_LEN, VOTE_AT } from './game.js';
import { FIELDS, FIELD_NAMES, CHORES, ITEM_FIELDS } from './facts.js';
import { roomById, STATIONS } from './layout.js';
import { Stage } from './view/stage.js';
import { Sound } from './audio.js';
import { Mind } from './ai.js';

const TITLE = 'Not Myself';
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(`floor.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem(`floor.${k}`) : localStorage.setItem(`floor.${k}`, JSON.stringify(v)); } catch { /* private window */ } },
};
const AWARDS = {
  day1: ['First day', 'Live a whole day as somebody else'],
  search: ['Nosy', 'Look at all five things of one person'],
  trap: ['No such brother', 'See through a trap'],
  streak: ['Word for word', 'Ten true answers in a row'],
  move: ['Moving house', 'Leave a body and take another'],
  ready: ['Homework', 'Know ten facts about somebody before you enter them'],
  accused: ['Look me in the eye', 'Survive an accusation'],
  chores: ['Good neighbour', 'Do 12 chores on one floor'],
  win: ['The last one', 'Be the only one left on the floor'],
  ghost: ['Nobody noticed', 'Win without ever being accused'],
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const root = document.getElementById('floor-game');
root.innerHTML = `<canvas class="view"></canvas><div class="tags"></div>
<div class="hud panel top" hidden><h1></h1><div class="goal"></div><ul class="chores"></ul></div>
<div class="hud panel clock" hidden><b></b> <span></span><div class="bar"><i></i></div></div>
<div class="hud panel folk" hidden></div>
<div class="hud toasts"></div>
<div class="hud panel prompt" hidden></div>
<div class="hud leave" hidden><button id="leave"><kbd>F</kbd>Kill this body and leave it</button></div>
<div class="hud keys" hidden></div>
<div class="hud side"><button class="quiet" id="b-book"><kbd>N</kbd>Notebook</button><button class="quiet" id="b-menu"><kbd>Esc</kbd>Menu</button></div>
<div class="fade"></div><div class="layer"></div>`;
const $ = (s) => root.querySelector(s);
const layer = $('.layer');

const stage = new Stage($('canvas.view'));
const sound = new Sound();
const mind = new Mind();
const vol = store.get('volume', { music: 0.5, effects: 0.6 });
Object.assign(sound, vol);
const ui = { pointer: null, hover: null, panel: null, talk: [], keys: new Set(), tab: null };
let game;
let awards = store.get('awards', {});
let best = store.get('best', { bodies: 0, days: 0, wins: 0 });

// ------------------------------------------------------------------ small things
function toast(text, kind = '', ms = 4200) {
  const box = $('.toasts');
  while (box.children.length > 2) box.firstChild.remove();
  const d = document.createElement('div');
  d.className = `toast ${kind}`;
  d.textContent = text;
  box.append(d);
  setTimeout(() => d.remove(), ms);
}
function award(k) {
  if (awards[k]) return;
  awards[k] = Date.now();
  store.set('awards', awards);
  (ui.fresh ||= []).push(k);
  toast(`Achievement: ${AWARDS[k][0]}. ${AWARDS[k][1]}.`, 'award', 5000);
  sound.fx('award');
}
const name = (i) => game.people[i].name;
const pic = (i) => stage.portraits[i];
const face = (s) => (s >= VOTE_AT ? 'x' : s >= 28 ? 'w' : '');

function newGame(save = null) {
  game = new Game(save ? { save } : { seed: Math.floor(Math.random() * 1e9) });
  window.__floor = { game, stage, ui, mind, sound, newGame, store }; // for the tests
  ui.talk = [];
  ui.fresh = [];
  ui.tab = null;
  stage.setPeople(game.people);
  stage.snap = !save;
  game.on(happened);
  root.querySelector('.tags').innerHTML = game.people.map((p) => `<div class="tag" data-i="${p.id}"></div>`).join('');
  hud(true);
}

// ------------------------------------------------------------------ what the game tells
const events = {
  enter({ who, first }) {
    sound.fx('enter');
    flash();
    ui.talk = [];
    ui.tab = who;
    if (game.stats.prepared >= 10) award('ready');
    if (game.phase === 'over') return;
    if (first) { toast(`You are inside ${name(who)}. You know nothing about ${name(who)}.`); toast('Search this room before morning: walk to a light and press E.', 'good', 7000); }
    else { award('move'); toast(`You are ${name(who)} now. Three more days.`); }
  },
  left({ who }) { sound.fx('leave'); flash(); toast(`${name(who)} is dead. Choose the next one.`, 'bad'); },
  save() { store.set('save', game.toJSON()); },
  morning({ day }) {
    sound.fx('morning');
    best.days = Math.max(best.days, day);
    toast(game.bodyDays === DAYS_NEEDED ? 'Last day in this body. Tonight you can leave it.' : `Day ${game.bodyDays} as ${game.me.name}. Do your chores (blue lights), and answer as ${game.me.name}.`);
  },
  day() { toast('The others are free now. They will come with questions.'); },
  found({ who, room, own }) { sound.fx('seen'); toast(`They found ${name(who)} dead in ${room === 'hall' ? 'the corridor' : own === who ? 'bed' : game.placeName(room)}. Now they know: it is one of them.`, 'bad', 6500); },
  evening() { sound.fx('evening'); cancelHold(); toast('Evening. Everybody meets in the kitchen.'); if (game.bodyDays >= 1) award('day1'); },
  missed({ chores }) { toast(`You did not do: ${chores.map((c) => CHORES[c].say.toLowerCase()).join(', ')}. They noticed.`, 'bad'); },
  night({ canLeave }) { toast(canLeave ? 'Three days are over. This body is yours to finish: press F.' : 'Night. When they sleep you can search other rooms. Walk softly.', canLeave ? 'good' : '', 5500); },
  coming({ who }) { sound.fx('ask'); toast(`${name(who)} is coming to talk to you.`); },
  question(q) { openQuestion(q); },
  answered(r) { showAnswer(r); },
  item(d) { sound.fx('paper'); openItem(d); if (Object.values(ITEM_FIELDS).flat().every((f) => game.known(d.who).includes(f))) award('search'); },
  chore({ chore, clean, other, left, seen }) {
    sound.fx('chore');
    if (other != null) toast(`That is the work of ${name(other)}. ${name(other)} will wonder.`, 'bad');
    else if (left == null) toast('That was not your work today.');
    else toast(clean ? `Done well.${left ? '' : ' All your chores are done: they trust you a little more.'}` : seen.length ? `Done, but clumsy. ${seen.map(name).join(' and ')} saw it.` : 'Done, but clumsy. Nobody saw it.', clean ? 'good' : '');
    if (game.stats.chores >= 12) award('chores');
  },
  seen({ who, kind, room }) {
    sound.fx('seen');
    toast({ own: `${name(who)} saw you go through your own things.`, search: `${name(who)} saw you go through the things of ${name(game.owner(room).id)}!`, inRoom: `${name(who)} saw you alone in ${game.placeName(room)}.`, nightRoom: `${name(who)} saw you at night in ${game.placeName(room)}!`, nightWalk: `${name(who)} saw you walking at night.` }[kind], 'bad');
  },
  woke({ who }) { sound.fx('seen'); toast(`${name(who)} woke up and saw you!`, 'bad'); },
  walker({ who }) { toast(`${name(who)} got up for a glass of water. Do not be seen.`); },
  whisper({ a, b, room }) { sound.fx('whisper'); toast(`${name(a)} and ${name(b)} are whispering in ${game.placeName(room)}. Go close, and they stop.`); },
  whispered({ stopped, d, b }) { if (stopped) toast('They fall silent when they see you.', 'good'); else if (d > 1) toast(`${name(b)} trusts you less now.`, 'bad'); },
  meeting() { openMeeting(); },
  innocent({ who }) { toast(`${name(who)} answered everything rightly. It is somebody else.`); },
  over(d) { openEnd(d); },
};
function happened(type, d) { events[type]?.(d); hud(true); }
function flash() { const f = $('.fade'); f.style.transition = 'none'; f.style.opacity = 0.9; f.offsetWidth; f.style.transition = ''; f.style.opacity = 0; } // eslint-disable-line no-unused-expressions

// ------------------------------------------------------------------ panels
// One panel at a time. While one is open the clock of the floor stands still.
function open(html, { close = null, kind = '', enter = null } = {}) {
  cancelHold();
  ui.keys.clear();
  layer.innerHTML = html;
  ui.panel = { close, enter, kind };
  layer.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { sound.fx('click'); shut(); }));
}
function shut() {
  const p = ui.panel;
  layer.innerHTML = '';
  ui.panel = null;
  p?.close?.();
}
const card = (inner, cls = '') => `<div class="veil"><div class="card panel ${cls}" role="dialog">${inner}</div></div>`;
const X = '<button class="quiet x" data-close aria-label="Close">Esc</button>';

function openItem({ who, kind, fresh, text }) {
  const p = game.people[who];
  let body;
  if (kind === 'photo') body = `<div class="photo"><img alt="" src="${stage.photo(p)}"><span class="hand">${esc(text.lines[0].replace('On the back, in ink: ', '').replace(/"/g, ''))}</span></div>`;
  else if (text.chat) body = `<div class="phone">${text.chat.map((c) => `<div><small>${esc(c.who)}</small>${esc(c.text)}</div>`).join('')}</div>`;
  else body = `<div class="sheet ${kind === 'drawer' ? 'wood' : 'hand'}">${text.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>`;
  const line = (f) => esc(who === game.body ? p.facts[f].t : `${p.name}: "${p.facts[f].t}"`);
  open(card(`${X}<h2>${esc(text.title)}${who === game.body ? '' : ` of ${esc(p.name)}`}</h2>${body}
    <div class="small">${fresh.length ? `New in your notebook${game.phase === 'night' ? ' (reading takes time: morning is closer)' : ''}:` : 'You knew this already:'}</div>
    <ul class="new">${ITEM_FIELDS[kind].map((f) => `<li class="${fresh.includes(f) ? '' : 'old'}">${line(f)}</li>`).join('')}</ul>
    <button data-close>Put it back <kbd style="margin:0 0 0 8px">E</kbd></button>`), { enter: shut, kind: 'item' });
}

function openBook(tab = null) {
  ui.tab = tab ?? (game.body != null ? game.body : ui.tab ?? game.alive[0]);
  const p = game.people[ui.tab];
  const k = game.known(ui.tab);
  open(card(`${X}<h2>Notebook</h2><div class="book"><nav>${game.people.map((q) => `<button data-t="${q.id}" class="${q.id === ui.tab ? 'on' : ''}"><img alt="" src="${pic(q.id)}"><span>${esc(q.name)}<br><small>${game.alive.includes(q.id) ? `${game.known(q.id).length} of ${FIELDS.length}` : 'dead'}${q.id === game.body ? ', you' : ''}</small></span></button>`).join('')}</nav>
    <div><ul class="facts">${FIELDS.map((f) => (k.includes(f) ? `<li>${esc(p.facts[f].t)}</li>` : `<li class="no">? ${esc(FIELD_NAMES[f])}</li>`)).join('')}</ul></div></div>`), { enter: shut, kind: 'book' });
  layer.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { sound.fx('click'); openBook(+b.dataset.t); }));
}

function openQuestion(q) {
  const found = q.hints.length ? `<div class="found"><span>${q.type === 'night' || q.type === 'chores' ? 'You know:' : 'You found:'}</span>${q.hints.map((h) => `<b>${esc(h)}</b>`).join('')}</div>` : '<div class="found none">You have found nothing about this. Say something clever.</div>';
  open(`<div class="talk panel" role="dialog"><img alt="" src="${pic(q.asker)}"><div>
    <div class="who">${q.final ? 'The last question. Only a true answer saves you.' : `${esc(name(q.asker))} asks you, ${esc(game.me.name)}`}</div>
    <div class="q">${esc(q.text)}</div>${found}
    <form><input type="text" id="answer" maxlength="240" autocomplete="off" placeholder="Answer as ${esc(game.me.name)}…" aria-label="Your answer"><button>Say it</button></form>
    </div></div>`, { kind: 'question' });
  const input = $('#answer');
  layer.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); if (input.value.trim()) send(input.value.trim()); });
  setTimeout(() => input.focus(), 60);
}
async function send(text) {
  if (ui.panel?.kind !== 'question') return;
  const q = game.q;
  ui.panel.kind = 'waiting';
  let r = null;
  if (mind.ready && text) {
    layer.querySelector('form').outerHTML = `<div class="you">You said: "${esc(text)}"</div><div class="q">${esc(name(q.asker))} looks at you…</div>`;
    r = await mind.judge(game, q, text, ui.talk.filter((t) => t.who === q.asker));
    if (game.q !== q) return;
  }
  // The game keeps a plainly right answer right; then the AI's words must not say otherwise.
  const own = game.judge(text).v;
  const fits = r && !(own === 'true' && r.verdict !== 'true');
  game.answer(text, r?.verdict || null, fits ? r.reply : null);
}
function showAnswer(r) {
  const q = r.q;
  ui.talk.push({ who: q.asker, q: q.text, a: r.text || '(said nothing)', r: r.reply });
  sound.fx(r.v);
  if (r.v === 'true') { if (q.type === 'trap') award('trap'); if (game.stats.streak >= 10) award('streak'); if (r.saved) award('accused'); }
  const head = { true: 'True', vague: 'Vague', wrong: 'Wrong' }[r.v];
  const why = r.v === 'true' ? (q.type === 'trap' ? 'That was a trap, and you did not fall for it.' : 'That is what the real one would say.')
    : r.v === 'vague' ? { 'half an answer': 'Half an answer: say the exact thing.', 'two answers': 'You gave two answers. The real one would know which.', silence: 'You said nothing.', 'no answer': 'You did not know it, and it showed.' }[r.why] || 'You did not say what they asked for.'
      : `${q.type === 'trap' ? 'It was a trap. ' : ''}The truth: ${r.truth}`;
  const s = Math.round(game.suspOf(q.asker));
  const move = r.final ? (r.saved ? 'They let you go. Every suspicion falls.' : '') : `${name(q.asker)} suspects you ${r.d > 0.5 ? `more (+${Math.round(r.d)})` : r.d < -0.5 ? `less (${Math.round(r.d)})` : 'as little as before'}. Now ${s} of 100${s >= VOTE_AT ? ': enough to vote against you' : ''}.`;
  open(`<div class="talk panel" role="dialog"><img alt="" src="${pic(q.asker)}"><div>
    <div class="you">You said: "${esc(r.text || '…')}"</div><div class="q">${esc(r.reply)}</div>
    <div class="why"><span class="verdict ${r.v}">${head}</span>${esc(why)}<br><span class="small">${esc(move)}</span></div>
    <button data-close id="go">Go on <kbd style="margin:0 0 0 8px">Enter</kbd></button></div></div>`, { kind: 'answer', enter: shut, close: () => { if (r.final) game.afterFinal(); } });
  ui.panel.since = performance.now();
}

function openMeeting() {
  const m = game.meeting;
  let k = 0;
  const show = () => {
    const l = m.lines[k];
    m.look = l.who;
    open(`<div class="talk panel" role="dialog"><img alt="" src="${pic(l.who)}"><div><div class="who">${esc(name(l.who))}${l.target === game.body ? ' points at you' : l.target != null ? ` points at ${esc(name(l.target))}` : ''}</div><div class="q">${esc(l.text)}</div><button id="go">Go on <kbd style="margin:0 0 0 8px">Enter</kbd></button></div></div>`, { kind: 'meet', enter: next });
    $('#go').addEventListener('click', next);
  };
  const next = () => { sound.fx('click'); if (++k < m.lines.length) show(); else yourTurn(); };
  const yourTurn = () => {
    m.look = game.body;
    open(`<div class="talk panel meet" role="dialog"><div><div class="who">Your turn, ${esc(game.me.name)}</div><div class="q">Whom do you suspect?</div>
      <div class="small" style="margin-bottom:10px">Those who trust you will listen. Those who suspect you already will like you less.</div>
      <div class="row pick">${game.others.map((i) => `<button data-b="${i}"><img alt="" src="${pic(i)}">${esc(name(i))}</button>`).join('')}<button data-b="-1" style="padding-left:16px">Nobody</button></div></div></div>`, { kind: 'pick', enter: () => {} });
    layer.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => { sound.fx('click'); vote(+b.dataset.b); }));
  };
  const vote = (t) => {
    const v = game.blame(t < 0 ? null : t);
    hud(true);
    const at = v.votes.filter((x) => x.target === game.body).length;
    const end = v.accused === game.body ? 'That is enough. They turn to you.' : v.accused != null ? `That is enough. ${name(v.accused)} has to answer them, not you.` : 'Not enough for anybody. They go to bed.';
    const done = () => { shut(); game.closeMeeting(); };
    open(`<div class="talk panel meet" role="dialog"><div><div class="who">They raise their hands (${v.need} against one person is enough)</div>
      <div class="votes">${v.votes.map((x) => `<div><img alt="" src="${pic(x.who)}"><span>${esc(name(x.who))}: <span class="${x.target === game.body ? 'me' : ''}">${x.target == null ? 'nobody' : x.target === game.body ? 'YOU' : esc(name(x.target))}</span></span></div>`).join('')}</div>
      <div class="why">${at ? `${at} against you. ` : 'Nobody voted against you. '}${esc(end)}</div><button id="go">Go on <kbd style="margin:0 0 0 8px">Enter</kbd></button></div></div>`, { kind: 'meet', enter: done });
    $('#go').addEventListener('click', done);
    if (v.accused === game.body) sound.fx('seen');
  };
  show();
}

function openEnd({ won, why, last }) {
  sound.fx(won ? 'win' : 'lose');
  store.set('save', null);
  const s = game.stats;
  const old = { ...best };
  best = { bodies: Math.max(best.bodies, s.bodies), days: Math.max(best.days, game.day), wins: best.wins + (won ? 1 : 0) };
  store.set('best', best);
  if (won) { award('win'); if (!s.accused) award('ghost'); }
  const list = why.map((w) => `<li>Day ${w.day}, ${esc(w.who.length > 2 ? 'everybody' : w.who.map(name).join(' and '))}: ${esc(w.why)}. <b>(+${w.d})</b></li>`).join('');
  open(card(`<h2>${won ? 'Only you are left.' : 'They know it is you.'}</h2>
    <p>${won ? 'The floor is quiet. Four doors stay closed. Downstairs, somebody presses the button of the lift.' : `Your last answer was "${esc(last.text || '…')}". ${esc(last.truth)}`}</p>
    ${!won && list ? `<p style="margin-bottom:4px"><b>What gave you away:</b></p><ul>${list}</ul>` : ''}
    <div class="stats"><div><b>${s.bodies}</b>bodies (best ${best.bodies})</div><div><b>${game.day}</b>days (best ${best.days})</div><div><b>${s.right} of ${s.answers}</b>answers true</div><div><b>${s.accused}</b>times accused</div></div>
    ${s.bodies > old.bodies && old.bodies ? '<p><b>A new record of bodies.</b></p>' : ''}
    ${ui.fresh?.length ? `<p>New achievements: <b>${ui.fresh.map((k) => AWARDS[k][0]).join(', ')}</b></p>` : ''}
    <button id="again">A new floor <kbd style="margin:0 0 0 8px">Enter</kbd></button>`, 'end'), { kind: 'end', enter: again });
  $('#again').addEventListener('click', again);
}
function again() { shut(); sound.fx('click'); newGame(); }

function openMenu(tab = 'main') {
  const ai = mind.hosted ? (mind.sample ? 'Claude judges the meaning of your answers and speaks for the neighbours.' : 'Not available on this page now. The game judges your answers by itself.') : mind.key ? 'Your key is used, and kept only in this browser.' : 'No key: the game judges your answers by itself. That is a whole game too.';
  const main = `<h2>${TITLE} <span class="small">(working title)</span></h2>
    <ul class="how"><li>You are a dark force inside one of five neighbours. Live as them for <b>${DAYS_NEEDED} days</b>, then kill the body and take the next one. Be the last one on the floor.</li>
    <li><b>Search</b> their room: every light holds facts. Best alone, or at night.</li><li><b>Answer</b> in your own words. True: suspicion falls. Vague: it rises, more each time. Wrong: it rises a lot.</li>
    <li>From <b>${VOTE_AT}</b> on (the white line) they vote against you. If most do, one last question decides.</li>
    <li>They also set <b>traps</b>: things about you that are not so.</li></ul>
    <p class="small"><kbd>W A S D</kbd>or click: walk &nbsp; <kbd>Shift</kbd>run &nbsp; <kbd>E</kbd>use (hold for chores) &nbsp; <kbd>N</kbd>notebook &nbsp; wheel: zoom</p>
    <div class="set"><label for="v-m">Music</label><input id="v-m" type="range" min="0" max="1" step="0.05" value="${vol.music}"><label for="v-e">Sounds</label><input id="v-e" type="range" min="0" max="1" step="0.05" value="${vol.effects}"></div>
    <div class="row"><button data-close>Play</button><button class="quiet" data-m="awards">Achievements</button><button class="quiet" data-m="ai">AI</button><button class="quiet" id="fresh">New floor</button></div>`;
  const aw = `<h2>Achievements</h2><div class="awards">${Object.entries(AWARDS).map(([k, [t, d]]) => `<div class="${awards[k] ? 'got' : ''}"><b>${t}</b>${d}</div>`).join('')}</div>
    <p>Best: ${best.bodies} bodies, ${best.days} days, ${best.wins} floors won.</p><button class="quiet" data-m="main">Back</button>`;
  const a = `<h2>AI</h2><p>${ai}</p><p class="small">The facts and the suspicion always belong to the game. An AI only understands your words better and gives the neighbours their own sentences.</p>
    ${mind.hosted ? '' : `<form id="kf" class="row" style="margin-bottom:14px"><input type="password" id="k" autocomplete="off" placeholder="Your own Anthropic or Google AI key" aria-label="AI key"><button>Keep</button>${mind.key ? '<button type="button" class="quiet" id="kx">Forget it</button>' : ''}</form>`}
    <div class="row"><button class="quiet" id="onoff">${mind.on ? 'Play without AI' : 'Use AI'}</button><button class="quiet" data-m="main">Back</button></div>`;
  open(card(X + { main, awards: aw, ai: a }[tab]), { kind: 'menu', enter: shut, close: ui.under || null });
  layer.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { sound.fx('click'); openMenu(b.dataset.m); }));
  $('#v-m')?.addEventListener('input', (e) => { vol.music = sound.music = +e.target.value; sound.volumes(); store.set('volume', vol); });
  $('#v-e')?.addEventListener('input', (e) => { vol.effects = sound.effects = +e.target.value; sound.volumes(); store.set('volume', vol); });
  $('#v-e')?.addEventListener('change', () => sound.fx('chore'));
  $('#fresh')?.addEventListener('click', (e) => { if (e.target.dataset.sure || game.body == null) { store.set('save', null); again(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Leave this floor for good?'; } });
  $('#kf')?.addEventListener('submit', (e) => { e.preventDefault(); if ($('#k').value.trim()) mind.setKey($('#k').value); openMenu('ai'); });
  $('#kx')?.addEventListener('click', () => { mind.setKey(''); openMenu('ai'); });
  $('#onoff')?.addEventListener('click', () => { mind.setOn(!mind.on); openMenu('ai'); });
}
function openContinue(save) {
  open(card(`<h2>${TITLE}</h2><p>You were inside somebody, on day ${save.day}. ${save.alive.length} people are left.</p><div class="row"><button id="cont">Go on <kbd style="margin:0 0 0 8px">Enter</kbd></button><button class="quiet" id="nf">A new floor</button></div>`), { kind: 'start', enter: () => go(save) });
  const go = (s) => { shut(); if (s) { newGame(s); happened('morning', { day: game.day }); } else store.set('save', null); };
  $('#cont').addEventListener('click', () => go(save));
  $('#nf').addEventListener('click', () => go(null));
}

// ------------------------------------------------------------------ the screen's edges
const GOALS = {
  enter: () => (game.stats.bodies ? 'Choose the next body: click a sleeper.' : 'Click a sleeper to enter their body.'),
  night: () => (game.canLeave ? 'This body has done its three days. Leave it, and take another.' : game.day === game.bodyDays && !game.bodyDays ? 'Search your room before morning. One look gives you facts.' : 'They sleep. Search a room for facts, or go to bed.'),
  morning: () => `Be ${game.me.name}: do your chores at the blue lights.`,
  day: () => `Be ${game.me.name}: answer what they ask.${game.choresLeft.length ? ' Your chores are not done!' : ''}`,
  evening: () => 'Everybody goes to the kitchen.',
  meeting: () => 'They say whom they suspect.',
};
let hudAt = 0;
function hud(now = false) {
  if (!game || (!now && performance.now() - hudAt < 120)) return;
  hudAt = performance.now();
  const ph = game.phase;
  const on = ph !== 'over';
  const inBody = game.body != null;
  $('.top').hidden = !on;
  $('.clock').hidden = !on || !inBody;
  $('.folk').hidden = !on || !inBody;
  if (!on) return;
  $('.top h1').textContent = inBody ? `You are ${game.me.name}, apartment ${game.me.apt}. ${game.alive.length} left on the floor.` : `${TITLE} (working title). Be the last one on this floor.`;
  $('.top .goal').textContent = GOALS[ph]?.() || '';
  $('.chores').innerHTML = inBody && ['morning', 'day'].includes(ph) ? [...game.me.chores].map((c) => `<li class="${game.choresDone.includes(c) ? 'done' : ''}"><i></i>${CHORES[c].say} <span class="small">${game.choresDone.includes(c) ? '' : `(${roomById[choreRoom[c]].name.toLowerCase()})`}</span></li>`).join('') : '';
  if (inBody) {
    const len = ph === 'night' ? game.nightLen : PHASE_LEN[ph] || 1;
    $('.clock b').textContent = { night: 'Night', morning: 'Morning', day: 'Day', evening: 'Evening', meeting: 'Evening' }[ph];
    const left = DAYS_NEEDED - game.bodyDays;
    $('.clock span').textContent = left > 0 ? (game.bodyDays ? `day ${game.bodyDays} of ${DAYS_NEEDED} in this body` : 'three days to go') : ph === 'night' ? 'you can leave now' : 'last day in this body';
    $('.clock .bar i').style.width = `${Math.min(100, ((ph === 'evening' || ph === 'meeting' ? 1 : game.t / len) * 100)).toFixed(1)}%`;
    const votes = game.votesNow();
    $('.folk').innerHTML = `<h2>How much they suspect you</h2>${game.others.map((i) => { const s = game.suspOf(i); const t = game.topOf(i); return `<div class="p"><img alt="" src="${pic(i)}"><div><div class="n"><span>${esc(name(i))}</span><em>${t === game.body ? 'would vote you' : t != null ? `votes ${esc(name(t))}` : Math.round(s)}</em></div><div class="m ${face(s)}"><i style="width:${Math.max(3, s).toFixed(0)}%"></i></div></div></div>`; }).join('')}
      <p class="key">${votes ? `${votes} would vote against you. ${game.votesNeeded} are enough.` : 'Past the white line they vote against you.'}</p>`;
  }
  $('.leave').hidden = !game.canLeave || !!ui.panel;
  $('.keys').hidden = !inBody || !!ui.panel;
  $('.side').hidden = !!ui.panel && ui.panel.kind !== 'item' && ui.panel.kind !== 'book' && ui.panel.kind !== 'menu';
  $('.keys').innerHTML = '<kbd>W A S D</kbd>or click: walk &nbsp; <kbd>Shift</kbd>run &nbsp; <kbd>E</kbd>use';
}
const choreRoom = Object.fromEntries(Object.entries(STATIONS).map(([k, s]) => [k, s.room]));

let promptKey = '';
function prompt() {
  const el = $('.prompt');
  const can = game.body != null && !ui.panel && !game.q && ['night', 'morning', 'day'].includes(game.phase);
  const b = can ? game.busy : null;
  const u = can && !b ? game.nearUse() : null;
  el.hidden = !b && !u;
  if (el.hidden) { promptKey = ''; return; }
  if (b) {
    if (promptKey !== 'busy') { promptKey = 'busy'; el.innerHTML = `${b.zone ? 'Hold, and let go in the green' : esc(b.u.label)}<div class="gauge">${b.zone ? `<u style="left:${b.zone[0] * 100}%;width:${(b.zone[1] - b.zone[0]) * 100}%"></u>` : ''}<i></i></div>`; }
    el.querySelector('i').style.width = `${Math.min(100, (b.t / b.dur) * 100)}%`;
  } else {
    const k = u.id + u.label;
    if (promptKey !== k) { promptKey = k; el.innerHTML = `<kbd>E</kbd>${esc(u.label)}${u.type === 'chore' ? ' <span class="small">hold</span>' : ''}`; }
  }
}
function tags() {
  const free = game.phase === 'enter' && !ui.panel;
  ui.hover = null;
  if (free && ui.pointer) {
    let bd = 90;
    for (const i of game.alive) { const h = stage.headOf(i, 0.2); const d = Math.hypot(h.x - ui.pointer.x, h.y - ui.pointer.y); if (d < bd) { bd = d; ui.hover = i; } }
    if (ui.pointerTag != null) ui.hover = ui.pointerTag;
  }
  root.querySelector('canvas.view').style.cursor = ui.hover != null ? 'pointer' : 'default';
  for (const el of root.querySelectorAll('.tag')) {
    const i = +el.dataset.i;
    const a = game.actors[i];
    const h = stage.headOf(i);
    const dead = !game.alive.includes(i);
    const show = !dead && h.in && a.state !== 'gone' && !(ui.panel && !['question', 'answer', 'waiting', 'meet', 'pick'].includes(ui.panel.kind)) && game.phase !== 'over';
    el.style.display = show ? '' : 'none';
    if (!show) continue;
    el.style.transform = `translate(${h.x.toFixed(1)}px,${h.y.toFixed(1)}px) translate(-50%,-100%)`;
    let html;
    let cls = 'tag';
    if (game.phase === 'enter') {
      const n = game.known(i).length;
      cls += ` sleeper${ui.hover === i ? ' on' : ''}`;
      html = `${esc(name(i))}<small>${n ? `${n} facts known` : `apartment ${game.people[i].apt}`}</small>`;
    } else if (i === game.body) html = 'You';
    else {
      const s = game.suspOf(i);
      const mark = a.state === 'lie' ? '' : a.asking ? '<span class="mark q">…</span>' : s >= VOTE_AT ? '<span class="mark e">!</span>' : s >= 28 ? '<span class="mark q">?</span>' : '';
      html = `${a.bubble ? `<span class="say ${a.whisper ? 'wh' : ''}">${esc(a.bubble)}</span>` : ''}${mark}${esc(name(i))}${a.state === 'lie' && a.stir > 4 ? `<span class="stir"><i style="width:${Math.min(100, a.stir)}%"></i></span>` : ''}`;
    }
    if (el.className !== cls) el.className = cls;
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
  }
}

// ------------------------------------------------------------------ hands
let holding = false;
function press() {
  if (ui.panel || game.q || holding) return;
  holding = true;
  const b = game.startUse();
  if (b) sound.fx('click');
}
function release() { if (!holding) return; holding = false; game.releaseUse(); }
function cancelHold() { holding = false; game?.cancelUse(); }
function leave() { if (game.canLeave && !ui.panel) { cancelHold(); game.leaveBody(); } }
const typing = (e) => e.target.matches?.('input[type=text],input[type=password]');

addEventListener('keydown', (e) => {
  sound.start();
  const p = ui.panel;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (!p) openMenu();
    else if (p.kind === 'question') send(''); // say nothing: a vague answer
    else if (['menu', 'item', 'book', 'answer'].includes(p.kind)) shut();
    else if (p.kind === 'meet') p.enter();
    else if (p.kind === 'pick') layer.querySelector('[data-b="-1"]').click();
    else if (p.kind === 'start') p.enter();
    else if (p.kind === 'end') p.enter();
    return;
  }
  if (typing(e)) return;
  const k = e.key.toLowerCase();
  if (p) {
    if (e.repeat) return;
    if ((k === 'enter' || k === ' ' || (k === 'e' && p.kind === 'item')) && p.enter && !(p.since && performance.now() - p.since < 350)) { if (document.activeElement?.tagName === 'BUTTON' && !document.activeElement.id && !document.activeElement.hasAttribute('data-close')) return; e.preventDefault(); p.enter(); }
    else if (k === 'n' && p.kind === 'book') shut();
    return;
  }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  ui.keys.add(k);
  if (k === 'e' || k === ' ') press();
  else if (k === 'n' || k === 'tab') openBook();
  else if (k === 'f') leave();
  else if (k === 'm') { vol.music = sound.music = sound.music ? 0 : 0.5; sound.volumes(); store.set('volume', vol); toast(sound.music ? 'Music on' : 'Music off'); }
});
addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); ui.keys.delete(k); if (k === 'e' || k === ' ') release(); });
addEventListener('blur', () => { ui.keys.clear(); cancelHold(); });
root.addEventListener('pointermove', (e) => { ui.pointer = { x: e.clientX, y: e.clientY }; const t = e.target.closest?.('.tag.sleeper'); ui.pointerTag = t ? +t.dataset.i : null; });
root.addEventListener('pointerdown', () => sound.start());
root.addEventListener('contextmenu', (e) => e.preventDefault());
root.addEventListener('click', (e) => {
  if (ui.panel || !game) return;
  if (e.target.closest('button,.prompt')) return;
  ui.pointer = { x: e.clientX, y: e.clientY };
  if (game.phase === 'enter') { const t = e.target.closest('.tag.sleeper'); tags(); const i = t ? +t.dataset.i : ui.hover; if (i != null) game.enter(i); return; }
  if (game.body == null) return;
  // a thing under the pointer, or the floor
  let hit = null;
  let bd = 42;
  for (const u of game.usables()) { if (u.hidden || (u.type === 'chore' && !u.mine)) continue; const s = stage.project(u.x, u.y, u.z); const d = Math.hypot(s.x - e.clientX, s.y - e.clientY); if (d < bd) { bd = d; hit = u; } }
  const run = e.shiftKey;
  if (hit) game.goTo(hit.sx, hit.sz, hit, run);
  else { const g = stage.ground(e.clientX, e.clientY); game.goTo(g.x, g.z, null, run); }
});
$('.prompt').addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
addEventListener('pointerup', release);
$('#leave').addEventListener('click', leave);
$('#b-book').addEventListener('click', () => { if (!ui.panel) { sound.fx('click'); openBook(); } });
$('#b-menu').addEventListener('click', () => { if (!ui.panel) { sound.fx('click'); openMenu(); } });
root.addEventListener('wheel', (e) => { if (!ui.panel) stage.zoom = Math.max(13, Math.min(46, stage.zoom * (e.deltaY > 0 ? 1.1 : 0.9))); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) { sound.ctx?.suspend?.(); } else sound.ctx?.resume?.(); });

// ------------------------------------------------------------------ the loop
let last = 0;
let stepAt = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  if (!ui.panel && !document.hidden) {
    const k = ui.keys;
    const dx = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const dz = (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
    if (dx || dz) game.move(dx, dz, k.has('shift'), dt);
    for (let n = ui.speed || 1; n > 0 && !ui.panel; n--) game.update(dt);
    if (game.mine?.state === 'walk' && now - stepAt > (game.mine.speed > 3.5 ? 210 : 330)) { stepAt = now; sound.fx('step'); }
  }
  stage.frame(dt, game, ui);
  tags();
  prompt();
  hud();
  sound.tick(['enter', 'night'].includes(game.phase) ? 'night' : game.tension >= VOTE_AT || game.phase === 'meeting' ? 'tense' : 'day');
}
function size() { stage.resize(innerWidth, innerHeight); }
addEventListener('resize', size);
(async () => {
  size();
  await stage.load();
  newGame();
  const save = store.get('save', null);
  if (save?.alive) openContinue(save);
  requestAnimationFrame(frame);
  root.dataset.ready = '1';
})();
